import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../api";
import { PasswordInput } from "../components/PasswordInput";
import { Banner, Field } from "../components/ui";
import { useFormGuard } from "../unsaved";

export function PasswordForm() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  useFormGuard(true, { currentPassword, newPassword, confirm });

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
        <form className="stack" onSubmit={(event) => void onSubmit(event)}>
          {error ? <Banner tone="error">{error}</Banner> : null}
          {message ? <Banner tone="ok">{message}</Banner> : null}
          <Field label="Current password">
            <PasswordInput autoComplete="current-password" required minLength={8} value={currentPassword} onChange={setCurrentPassword} />
          </Field>
          <Field label="New password">
            <PasswordInput autoComplete="new-password" required minLength={8} value={newPassword} onChange={setNewPassword} />
          </Field>
          <Field label="Repeat new password">
            <PasswordInput autoComplete="new-password" required minLength={8} value={confirm} onChange={setConfirm} />
          </Field>
          <button className="btn primary" type="submit" disabled={saving}>
            {saving ? "Saving…" : "Update password"}
          </button>
        </form>
  );
}
