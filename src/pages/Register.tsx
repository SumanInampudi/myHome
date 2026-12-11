import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ApiError } from "../api";
import { useAuth } from "../auth";
import { AuthFrame, Banner, Field, useTitle } from "../components/ui";

export function Register() {
  const { user, loading, register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [signupCode, setSignupCode] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useTitle("Create account · EvLeaf");

  if (loading) return <p className="boot">Loading EvLeaf…</p>;
  if (user) return <Navigate to="/books" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Those passwords do not match.");
      return;
    }
    setSaving(true);
    try {
      await register({ name, email, password, signupCode });
      navigate("/books", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create the account.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AuthFrame
      title="Create your account"
      lede="Ask a partner for the code. You choose the password, and there is no email check. The partnership has five seats."
      footer={
        <>
          Already registered? <Link to="/login">Sign in</Link>
        </>
      }
    >
      <form className="stack" onSubmit={(event) => void onSubmit(event)}>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Field label="Your name">
          <input autoComplete="name" required minLength={2} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Email">
          <input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>
        <Field label="Password">
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Field label="Repeat password">
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </Field>
        <Field label="Partner code">
          <input autoComplete="off" required value={signupCode} onChange={(event) => setSignupCode(event.target.value)} />
        </Field>
        <button className="btn primary" type="submit" disabled={saving}>
          {saving ? "Creating…" : "Create account"}
        </button>
      </form>
    </AuthFrame>
  );
}
