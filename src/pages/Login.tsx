import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { errorMessage } from "../api";
import { useAuth } from "../auth";
import { IDLE_MINUTES } from "../idle";
import { autoPasskeyHeld, cancelPasskeyLogin, PasskeyCancelled, passkeySupported, preparePasskeyLogin, savedPasskey, unlockName } from "../passkey";
import { entryPath } from "../settings";
import { PasswordInput } from "../components/PasswordInput";
import { AuthFrame, Banner, Field, useTitle } from "../components/ui";

export function Login() {
  const { user, loading, expired, login, loginWithPasskey } = useAuth();
  const [passkey, setPasskey] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useTitle("Sign in · My Pocket");

  useEffect(() => {
    let live = true;
    let timer = 0;
    const prepare = () => void preparePasskeyLogin().catch(() => undefined);
    void passkeySupported().then((ok) => {
      if (!live) return;
      setPasskey(ok);
      if (!ok) return;
      prepare();
      timer = window.setInterval(prepare, 60_000);
    });
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, []);

  const autoTried = useRef(false);
  useEffect(() => cancelPasskeyLogin, []);
  const autoUnlock = useRef<() => void>(() => undefined);
  const from = (location.state as { from?: string } | null)?.from;
  const signedOut = !loading && !user;
  useEffect(() => {
    if (!passkey || !signedOut || autoTried.current || !savedPasskey()) return;
    if (from && autoPasskeyHeld()) {
      autoTried.current = true;
      return;
    }
    let timer = 0;
    const start = () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      timer = window.setTimeout(() => {
        if (autoTried.current || document.visibilityState !== "visible") return;
        autoTried.current = true;
        document.removeEventListener("visibilitychange", start);
        autoUnlock.current();
      }, 300);
    };
    document.addEventListener("visibilitychange", start);
    start();
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", start);
    };
  }, [passkey, signedOut, from]);

  if (loading) return <p className="boot">Loading My Pocket…</p>;
  const next = () => (from && from.startsWith("/books/") ? from : entryPath());
  if (user) return <Navigate to={next()} replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      await login(email, password);
      navigate(next(), { replace: true });
    } catch (err) {
      setError(errorMessage(err, "Could not sign in."));
    } finally {
      setSaving(false);
    }
  }

  async function unlock(choose = false, auto = false) {
    autoTried.current = true;
    setError("");
    setUnlocking(true);
    try {
      await loginWithPasskey(choose);
      navigate(next(), { replace: true });
    } catch (err) {
      const refused = auto && err instanceof DOMException;
      if (!(err instanceof PasskeyCancelled) && !refused) setError(errorMessage(err, "Could not sign in."));
      preparePasskeyLogin().catch(() => undefined);
    } finally {
      setUnlocking(false);
    }
  }

  autoUnlock.current = () => {
    if (email || password || saving || unlocking || document.activeElement instanceof HTMLInputElement) return;
    void unlock(false, true);
  };

  const remembered = passkey ? savedPasskey() : null;
  const unlockButton = (
    <button className={remembered ? "btn primary" : "btn ghost"} type="button" disabled={unlocking || saving} onClick={() => void unlock()}>
      <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9v1M15 9v1M12 9v4h-1M9 16a4 4 0 0 0 6 0" />
      </svg>
      {unlocking ? "Checking…" : `Sign in with ${unlockName()}`}
    </button>
  );

  return (
    <AuthFrame
      title="Sign in"
      lede={remembered ? `Welcome back, ${remembered.name}.` : "Use the email and password you chose."}
      footer={
        <>
          Need an account? <Link to="/register">Create one</Link>
        </>
      }
    >
      <form className="stack" onSubmit={(event) => void onSubmit(event)}>
        {expired && !error ? <p className="session-ended" role="status">{expired === "idle" ? `Your session ended after ${IDLE_MINUTES} minutes of inactivity. Sign in again to continue.` : "You were signed out. Sign in again to continue."}</p> : null}
        {error ? <Banner tone="error">{error}</Banner> : null}
        {remembered ? (
          <div className="passkey-login">
            {unlockButton}
            <button className="text-btn" type="button" disabled={unlocking || saving} onClick={() => void unlock(true)}>
              Use a different account
            </button>
            <p className="passkey-or">or use your password</p>
          </div>
        ) : null}
        <Field label="Email">
          <input type="email" autoComplete="email" required value={email} onFocus={cancelPasskeyLogin} onChange={(event) => setEmail(event.target.value)} />
        </Field>
        <Field label="Password">
          <PasswordInput autoComplete="current-password" required minLength={8} value={password} onFocus={cancelPasskeyLogin} onChange={setPassword} />
        </Field>
        <button className={remembered ? "btn ghost" : "btn primary"} type="submit" disabled={saving || unlocking}>
          {saving ? "Signing in…" : "Sign in"}
        </button>
        {passkey && !remembered ? unlockButton : null}
      </form>
    </AuthFrame>
  );
}
