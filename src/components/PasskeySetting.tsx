import { useEffect, useState, type FormEvent } from "react";
import { errorMessage } from "../api";
import { useAuth } from "../auth";
import { askConfirm } from "../confirm";
import { formatDateShort } from "../format";
import { addPasskey, forgetPasskey, listPasskeys, PasskeyCancelled, passkeySupported, removePasskey, savedPasskey, unlockName, type Passkey } from "../passkey";
import { closeForm, useFormGuard } from "../unsaved";
import { Banner, Button, Field } from "./ui";

export function PasskeySetting() {
  const { user } = useAuth();
  const [supported, setSupported] = useState(false);
  const [list, setList] = useState<Passkey[]>([]);
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const name = unlockName();
  const passwordDirty = useFormGuard(asking, password);
  const title = name === "Face ID" ? "Face ID" : "Fingerprint or face unlock";

  useEffect(() => {
    let live = true;
    void passkeySupported().then(async (ok) => {
      if (!ok || !live) return;
      const passkeys = await listPasskeys().catch(() => null);
      if (!passkeys || !live) return;
      const saved = savedPasskey();
      if (saved && saved.userId === user?.id && !passkeys.some((item) => item.id === saved.id)) forgetPasskey();
      setList(passkeys);
      setSupported(true);
    });
    return () => {
      live = false;
    };
  }, [user?.id]);

  if (!supported || !user) return null;
  const saved = savedPasskey();
  const here = saved?.userId === user.id ? list.find((item) => item.id === saved.id) : undefined;
  const others = list.filter((item) => item.id !== here?.id);

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setNote("");
    setError("");
    try {
      await action();
    } catch (err) {
      if (!(err instanceof PasskeyCancelled)) setError(errorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: Passkey) {
    if (!(await askConfirm({ title: `Turn off ${name}?`, message: `${item.device || "This phone"} will need your password to sign in.`, confirmLabel: "Turn off", danger: true }))) return;
    await run(async () => {
      setList(await removePasskey(item.id));
      setNote(`${title} is off for ${item.device || "that phone"}.`);
    }, `Could not turn off ${name}.`);
  }

  function turnOn(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    void run(async () => {
      setList(await addPasskey(user, password));
      setAsking(false);
      setPassword("");
      setNote(`${title} is on. Use it the next time you sign in.`);
    }, `Could not turn on ${name}.`);
  }

  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(here) || asking}
        className="setting-toggle"
        disabled={busy}
        onClick={() => {
          setNote("");
          setError("");
          if (here) void remove(here);
          else if (asking) {
            void closeForm(passwordDirty, () => {
              setPassword("");
              setAsking(false);
            });
          } else {
            setPassword("");
            setAsking(true);
          }
        }}
      >
        <span>
          <b>Sign in with {name}</b>
          <small>Unlock My Pocket on this phone without typing your password.</small>
        </span>
        <i aria-hidden="true" />
      </button>
      {asking && !here ? (
        <form className="passkey-confirm" onSubmit={turnOn}>
          <Field label="Confirm your password">
            <input type="password" autoComplete="current-password" required autoFocus value={password} onChange={(event) => setPassword(event.target.value)} />
          </Field>
          <Button type="submit" tone="primary" size="small" disabled={busy}>
            {busy ? "Setting up…" : "Turn on"}
          </Button>
        </form>
      ) : null}
      {others.length ? (
        <ul className="passkey-list">
          {others.map((item) => (
            <li key={item.id}>
              <span>
                <b>{item.device || "Phone"}</b>
                <small>Added {formatDateShort(item.createdAt.slice(0, 10))}</small>
              </span>
              <Button size="small" disabled={busy} onClick={() => void remove(item)}>Remove</Button>
            </li>
          ))}
        </ul>
      ) : null}
      {note ? <Banner tone="ok">{note}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
    </>
  );
}
