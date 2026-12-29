import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../api";
import { askConfirm } from "../confirm";
import { DetailList, PeekList, PeekRow } from "../components/PeekList";
import { Banner, BottomSheet, Button, Icon, PageHeader, SheetActions, useTitle, Skeleton } from "../components/ui";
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
  const [detailId, setDetailId] = useState<string | null>(null);
  useTitle("Revenue components · My Pocket");

  const components = data?.components ?? [];
  const editingRow = components.find((component) => component.id === editing);
  const detail = components.find((component) => component.id === detailId) ?? null;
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
      const ok = await askConfirm({ title: "Rename income type", message: `“${editingRow.name}” is used on ${uses}. Renaming it to “${next}” will change the name on every one of them.`, confirmLabel: "Rename" });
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
    if (!(await askConfirm({ title: "Remove income type", message: `Remove the “${component.name}” income type?`, confirmLabel: "Remove", danger: true }))) return;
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
        back="/books"
        title="Revenue components"
        lede="A component name is shared. Renaming it updates every revenue entry that uses it. A component with revenue cannot be removed."
        action={
          <Button
            tone="primary"
            className="btn-icon"
            onClick={() => {
              reset();
              setAdding(true);
            }}
            disabled={adding}
            aria-label="New component"
            title="New component"
          >
            <Icon name="plus" />
          </Button>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {formError && !sheetOpen ? <Banner tone="error">{formError}</Banner> : null}
      {loading ? <Skeleton label="Loading components…" /> : null}
      {!loading && components.length === 0 && !adding ? <p className="empty">No revenue components yet.</p> : null}
      {components.length > 0 ? (
        <PeekList>
          {components.map((component) => (
            <PeekRow
              key={component.id}
              title={component.name}
              meta={
                component.entryCount === 0
                  ? "Not used"
                  : component.entryCount === 1
                    ? "1 revenue entry"
                    : `${component.entryCount} revenue entries`
              }
              onOpen={() => setDetailId(component.id)}
            />
          ))}
        </PeekList>
      ) : null}

      <BottomSheet open={Boolean(detail)} title={detail?.name ?? "Component"} dialog onClose={() => setDetailId(null)}>
        {detail ? (
          <div className="detail-sheet">
            <DetailList
              rows={[
                { label: "Name", value: detail.name },
                {
                  label: "Used on",
                  value:
                    detail.entryCount === 0
                      ? "Not used"
                      : detail.entryCount === 1
                        ? "1 revenue entry"
                        : `${detail.entryCount} revenue entries`,
                },
              ]}
            />
            <div className="detail-actions">
              <button
                className="icon-btn"
                type="button"
                aria-label={`Edit ${detail.name}`}
                title="Edit"
                onClick={() => {
                  setDetailId(null);
                  setAdding(false);
                  setEditing(detail.id);
                  setName(detail.name);
                  setFormError("");
                }}
              >
                <Icon name="pencil" />
              </button>
              {detail.entryCount === 0 && components.length > 1 ? (
                <button
                  className="icon-btn danger"
                  type="button"
                  aria-label={`Remove ${detail.name}`}
                  title="Remove"
                  onClick={() => {
                    setDetailId(null);
                    void remove(detail);
                  }}
                >
                  <Icon name="trash" />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </BottomSheet>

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
          <SheetActions
            saving={saving}
            onCancel={reset}
            actionLabel={editing ? "Save changes" : "Add component"}
            actionIcon={editing ? "check" : "plus"}
          />
        </form>
      </BottomSheet>
    </div>
  );
}
