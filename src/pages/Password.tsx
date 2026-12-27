import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { Banner, Field, PageHeader, useTitle } from "../components/ui";

export function Password() {
  const { user } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  useTitle("Password · My Pocket");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (newPassword !== confirm) {
      setError("Those new passwords do not match.");
      return;
    }
    setSaving(true);
    try {
      await api("/api/auth/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
      setMessage("Password updated.");
    } catch (err) {
      setError(errorMessage(err, "Could not update the password."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page">
      <PageHeader
        back="/books"
        eyebrow={user?.email ?? "Account"}
        title="Password"
        lede="Change the password for this account. There is no reset email, so keep the new one somewhere you can find it."
      />
      <section className="panel" style={{ maxWidth: 520 }}>
        <form className="stack" onSubmit={(event) => void onSubmit(event)}>
          {error ? <Banner tone="error">{error}</Banner> : null}
          {message ? <Banner tone="ok">{message}</Banner> : null}
          <Field label="Current password">
            <input
              type="password"
              autoComplete="current-password"
              required
              minLength={8}
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
            />
          </Field>
          <Field label="New password">
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />
          </Field>
          <Field label="Repeat new password">
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </Field>
          <button className="btn primary" type="submit" disabled={saving}>
            {saving ? "Saving…" : "Update password"}
          </button>
        </form>
      </section>
    </div>
  );
}
