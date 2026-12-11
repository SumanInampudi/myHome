import { useState, type FormEvent } from "react";
import { api, ApiError } from "../api";
import { EditActions } from "../components/ledger/RowActions";
import { Banner, Button, Icon, PageHeader, useTitle } from "../components/ui";
import type { NamedOption } from "../types";
import { useLoad } from "../useLoad";

type TypePage = { categories: NamedOption[] };

export function ExpenseTypes() {
  const { data, error, loading, reload } = useLoad(() => api<TypePage>("/api/expense-categories"));
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  useTitle("Expense types · EvLeaf");

  const categories = data?.categories ?? [];
  const editingRow = categories.find((category) => category.id === editing);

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
      const uses = editingRow.entryCount === 1 ? "1 expense" : `${editingRow.entryCount} expenses`;
      const ok = window.confirm(`“${editingRow.name}” is used on ${uses}. Renaming it to “${next}” will change the name on every one of them.`);
      if (!ok) return;
    }
    setFormError("");
    setSaving(true);
    try {
      await api(editing ? `/api/expense-categories/${editing}` : "/api/expense-categories", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({ name: next }),
      });
      reset();
      await reload();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not save that expense type.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(category: NamedOption) {
    if (category.entryCount > 0) return;
    if (!window.confirm(`Remove the “${category.name}” expense type?`)) return;
    setFormError("");
    try {
      await api(`/api/expense-categories/${category.id}`, { method: "DELETE" });
      if (editing === category.id) reset();
      await reload();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not remove that expense type.");
    }
  }

  const editor = (
    <form className="inline-form" onSubmit={(event) => void onSubmit(event)}>
      <input className="grow" required minLength={2} maxLength={40} aria-label="Expense type name" placeholder="Type name" value={name} onChange={(event) => setName(event.target.value)} />
      <EditActions saving={saving} onCancel={reset} />
    </form>
  );

  return (
    <div className="page">
      <PageHeader
        title="Expense types"
        lede="A type name is shared. Renaming it updates every expense that uses it. A type with expenses cannot be removed."
        action={
          <Button tone="primary" onClick={() => { reset(); setAdding(true); }} disabled={adding}>
            <Icon name="plus" /> New type
          </Button>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {formError ? <Banner tone="error">{formError}</Banner> : null}
      <div className="table-card panel compact-card">
        {adding ? <div className="editor-band">{editor}</div> : null}
        {loading ? <p className="empty">Loading types…</p> : null}
        {!loading && categories.length === 0 && !adding ? <p className="empty">No expense types yet.</p> : null}
        {categories.length > 0 ? (
          <table className="ledger compact">
            <thead>
              <tr>
                <th>Name</th>
                <th>Used on</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {categories.map((category) =>
                editing === category.id ? (
                  <tr key={category.id} className="editor-row">
                    <td colSpan={3}>{editor}</td>
                  </tr>
                ) : (
                  <tr key={category.id}>
                    <td data-label="Name">{category.name}</td>
                    <td data-label="Used on">{category.entryCount === 0 ? "Not used" : category.entryCount === 1 ? "1 expense" : `${category.entryCount} expenses`}</td>
                    <td className="actions" data-label="">
                      <div className="row-actions">
                        <button
                          className="icon-btn"
                          type="button"
                          aria-label={`Edit ${category.name}`}
                          onClick={() => {
                            setAdding(false);
                            setEditing(category.id);
                            setName(category.name);
                            setFormError("");
                          }}
                        >
                          <Icon name="pencil" />
                        </button>
                        {category.entryCount === 0 && categories.length > 1 ? (
                          <button className="icon-btn danger" type="button" aria-label={`Remove ${category.name}`} onClick={() => void remove(category)}>
                            <Icon name="trash" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        ) : null}
      </div>
    </div>
  );
}
