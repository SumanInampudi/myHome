import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../api";
import { Banner, BottomSheet, Button, Icon, PageHeader, useTitle } from "../components/ui";
import type { NamedOption } from "../types";
import { useLoad } from "../useLoad";

type ComponentPage = { components: NamedOption[] };

export function RevenueComponents() {
  const { data, error, loading, reload } = useLoad(() => api<ComponentPage>("/api/revenue-components"));
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  useTitle("Revenue components · My Pocket");

  const components = data?.components ?? [];
  const editingRow = components.find((component) => component.id === editing);
  const sheetOpen = adding || Boolean(editing);

  function reset() {
    setAdding(false);
    setEditing(null);
    setName("");
    setFormError("");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next = name.trim();
    if (editingRow && editingRow.entryCount > 0 && next !== editingRow.name) {
      const uses = editingRow.entryCount === 1 ? "1 revenue entry" : `${editingRow.entryCount} revenue entries`;
      const ok = window.confirm(`“${editingRow.name}” is used on ${uses}. Renaming it to “${next}” will change the name on every one of them.`);
      if (!ok) return;
    }
    setFormError("");
    setSaving(true);
    try {
      await api(editing ? `/api/revenue-components/${editing}` : "/api/revenue-components", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({ name: next }),
      });
      reset();
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not save that revenue component."));
    } finally {
      setSaving(false);
    }
  }

  async function remove(component: NamedOption) {
    if (component.entryCount > 0) return;
    if (!window.confirm(`Remove the “${component.name}” revenue component?`)) return;
    setFormError("");
    try {
      await api(`/api/revenue-components/${component.id}`, { method: "DELETE" });
      if (editing === component.id) reset();
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not remove that revenue component."));
    }
  }

  return (
    <div className="page">
      <PageHeader
        title="Revenue components"
        lede="A component name is shared. Renaming it updates every revenue entry that uses it. A component with revenue cannot be removed."
        action={
          <Button
            tone="primary"
            onClick={() => {
              reset();
              setAdding(true);
            }}
            disabled={adding}
          >
            <Icon name="plus" /> New component
          </Button>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {formError && !sheetOpen ? <Banner tone="error">{formError}</Banner> : null}
      <div className="table-card panel compact-card">
        {loading ? <p className="empty">Loading components…</p> : null}
        {!loading && components.length === 0 && !adding ? <p className="empty">No revenue components yet.</p> : null}
        {components.length > 0 ? (
          <table className="ledger compact">
            <thead>
              <tr>
                <th>Name</th>
                <th>Used on</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {components.map((component) => (
                <tr key={component.id} className={editing === component.id ? "editing" : undefined}>
                  <td data-label="Name">{component.name}</td>
                  <td data-label="Used on">
                    {component.entryCount === 0
                      ? "Not used"
                      : component.entryCount === 1
                        ? "1 revenue entry"
                        : `${component.entryCount} revenue entries`}
                  </td>
                  <td className="actions" data-label="">
                    <div className="row-actions">
                      <button
                        className="icon-btn"
                        type="button"
                        aria-label={`Edit ${component.name}`}
                        onClick={() => {
                          setAdding(false);
                          setEditing(component.id);
                          setName(component.name);
                          setFormError("");
                        }}
                      >
                        <Icon name="pencil" />
                      </button>
                      {component.entryCount === 0 && components.length > 1 ? (
                        <button className="icon-btn danger" type="button" aria-label={`Remove ${component.name}`} onClick={() => void remove(component)}>
                          <Icon name="trash" />
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>

      <BottomSheet open={sheetOpen} title={editing ? "Edit component" : "New component"} onClose={reset}>
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <form className="sheet-stack" onSubmit={(event) => void onSubmit(event)}>
          <label className="exp-field">
            <span>Name</span>
            <input
              required
              minLength={2}
              maxLength={40}
              aria-label="Revenue component name"
              placeholder="Component name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <div className="sheet-actions">
            <Button type="button" onClick={reset} disabled={saving}>
              Cancel
            </Button>
            <Button tone="primary" type="submit" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Add component"}
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
