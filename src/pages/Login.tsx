import { entryPath } from "../settings";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { errorMessage } from "../api";
import { useAuth } from "../auth";
import { AuthFrame, Banner, Field, useTitle } from "../components/ui";

export function Login() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useTitle("Sign in · My Pocket");

  if (loading) return <p className="boot">Loading My Pocket…</p>;
  const from = (location.state as { from?: string } | null)?.from;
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

  return (
    <AuthFrame
      title="Sign in"
      lede="Use the email and password you chose."
      footer={
        <>
          Need an account? <Link to="/register">Create one</Link>
        </>
      }
    >
      <form className="stack" onSubmit={(event) => void onSubmit(event)}>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Field label="Email">
          <input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>
        <Field label="Password">
          <input
            type="password"
            autoComplete="current-password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <button className="btn primary" type="submit" disabled={saving}>
          {saving ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthFrame>
  );
}
