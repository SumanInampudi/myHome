import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "../api";
import { askConfirm } from "../confirm";
import { ListFind } from "../components/ListFind";
import { DetailList, PeekList, PeekRow } from "../components/PeekList";
import { Banner, BottomSheet, Button, Field, Icon, IndianDateInput, PageHeader, RupeeInput, SheetActions, useTitle, Skeleton } from "../components/ui";
import { entryHref } from "../entryLinks";
import { formatDateLong, money, moneyPlain, paiseToInput, todayISO } from "../format";
import { matchesFind } from "../listFind";
import { swipeBtn } from "../listSwipe";
import { useLoad } from "../useLoad";

type Asset = {
  id: string;
  name: string;
  purchasedOn: string;
  costCents: number;
  lifeMonths: number | null;
  note: string;
  expenseId: string | null;
  expenseLabel: string | null;
  createdByName: string;
  bookCents: number;
  monthlyCents: number;
};

type AssetPage = {
  today: string;
  assets: Asset[];
  costCents: number;
  bookCents: number;
  expenseOptions: { id: string; spentOn: string; amountCents: number; note: string; categoryName: string }[];
};

export function Assets() {
  const { data, error, loading, reload } = useLoad(() => api<AssetPage>("/api/assets"));
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [purchasedOn, setPurchasedOn] = useState(todayISO);
  const [cost, setCost] = useState("");
  const [lifeMonths, setLifeMonths] = useState("");
  const [note, setNote] = useState("");
  const [expenseId, setExpenseId] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [find, setFind] = useState("");
  useTitle("Assets · My Pocket");
  const detail = data?.assets.find((asset) => asset.id === detailId) ?? null;
  const shownAssets = (data?.assets ?? []).filter((asset) => matchesFind(find, [asset.name, asset.note, asset.purchasedOn, moneyPlain(asset.costCents), moneyPlain(asset.bookCents)]));

  function reset() {
    setEditing(null);
    setOpen(false);
    setName("");
    setPurchasedOn(todayISO());
    setCost("");
    setLifeMonths("");
    setNote("");
    setExpenseId("");
    setFormError("");
  }

  function beginEdit(asset: Asset) {
    setEditing(asset.id);
    setOpen(true);
    setName(asset.name);
    setPurchasedOn(asset.purchasedOn);
    setCost(paiseToInput(asset.costCents));
    setLifeMonths(asset.lifeMonths ? String(asset.lifeMonths) : "");
    setNote(asset.note);
    setExpenseId(asset.expenseId ?? "");
    setFormError("");
  }

  function pickExpense(id: string) {
    setExpenseId(id);
    const option = data?.expenseOptions.find((row) => row.id === id);
    if (!option) return;
    if (!cost) setCost(paiseToInput(option.amountCents));
    if (!name && option.note) setName(option.note.slice(0, 80));
    setPurchasedOn(option.spentOn);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      await api(editing ? `/api/assets/${editing}` : "/api/assets", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({ name, purchasedOn, cost, lifeMonths, note, expenseId }),
      });
      reset();
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not save that asset."));
    } finally {
      setSaving(false);
    }
  }

  async function remove(asset: Asset) {
    if (!(await askConfirm({ title: "Remove asset", message: `Remove “${asset.name}” from the asset register? Expenses are not changed.`, confirmLabel: "Remove", danger: true }))) return;
    try {
      await api(`/api/assets/${asset.id}`, { method: "DELETE" });
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not remove that asset."));
    }
  }

  return (
    <div className="page">
      <PageHeader
        back="/books"
        title="Assets"
        lede={
          data
            ? `${data.assets.length} assets · cost ${money(data.costCents)} · book value today ${money(data.bookCents)}. Value falls in a straight line over the useful life.`
            : "Chargers, equipment, and anything that lasts."
        }
        action={
          <Button
            tone="primary"
            className="btn-icon"
            onClick={() => {
              reset();
              setOpen(true);
            }}
            disabled={open && !editing}
            aria-label="New asset"
            title="New asset"
          >
            <Icon name="plus" />
          </Button>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {formError && !open ? <Banner tone="error">{formError}</Banner> : null}
      {loading && !data ? <Skeleton label="Loading assets…" /> : null}
      {data && data.assets.length === 0 && !open ? <p className="empty">No assets yet.</p> : null}
      {data && data.assets.length > 0 ? <ListFind value={find} onChange={setFind} placeholder="Find asset or note" label="Find assets" /> : null}
      {data && data.assets.length > 0 && shownAssets.length === 0 ? <p className="empty">Nothing matches that find.</p> : null}
      {shownAssets.length > 0 ? (
        <PeekList swipe>
          {shownAssets.map((asset) => (
            <PeekRow
              key={asset.id}
              title={asset.name}
              meta={asset.lifeMonths ? `${asset.lifeMonths} months` : "Kept at cost"}
              value={money(asset.bookCents)}
              onOpen={() => setDetailId(asset.id)}
              swipeId={`asset-${asset.id}`}
              swipeEnd={[
                swipeBtn("edit", "Edit", "pencil", "edit", () => beginEdit(asset)),
                swipeBtn("remove", "Remove", "trash", "remove", () => void remove(asset)),
              ]}
            />
          ))}
        </PeekList>
      ) : null}

      <BottomSheet open={Boolean(detail)} title={detail?.name ?? "Asset"} dialog onClose={() => setDetailId(null)}>
        {detail ? (
          <div className="detail-sheet">
            <DetailList
              rows={[
                { label: "Bought", value: formatDateLong(detail.purchasedOn) },
                { label: "Cost", value: money(detail.costCents) },
                { label: "Book value", value: money(detail.bookCents) },
                {
                  label: "Life",
                  value: detail.lifeMonths ? `${detail.lifeMonths} months · ${money(detail.monthlyCents)}/month` : "Kept at cost",
                },
                {
                  label: "Expense",
                  value: detail.expenseId ? (
                    <Link className="text-link" to={entryHref("expense", detail.expenseId)}>
                      {detail.expenseLabel ? detail.expenseLabel.replace(/(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1") : "Linked expense"}
                    </Link>
                  ) : (
                    "Not linked"
                  ),
                },
                { label: "Note", value: detail.note || "—" },
              ]}
            />
            <span className="share-track" aria-hidden="true">
              <i style={{ width: `${detail.costCents ? (detail.bookCents / detail.costCents) * 100 : 0}%` }} />
            </span>
            <div className="detail-actions">
              <button
                className="icon-btn"
                type="button"
                aria-label={`Edit ${detail.name}`}
                title="Edit"
                onClick={() => {
                  setDetailId(null);
                  beginEdit(detail);
                }}
              >
                <Icon name="pencil" />
              </button>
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
            </div>
          </div>
        ) : null}
      </BottomSheet>

      <BottomSheet open={open} title={editing ? "Edit asset" : "New asset"} onClose={reset}>
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <form className="form-grid sheet-stack" onSubmit={(event) => void onSubmit(event)}>
          <Field label="Bought with expense (optional)" wide>
            <select value={expenseId} onChange={(event) => pickExpense(event.target.value)}>
              <option value="">Not linked</option>
              {data?.expenseOptions.map((row) => (
                <option key={row.id} value={row.id}>
                  {formatDateLong(row.spentOn)} · {row.categoryName} · {money(row.amountCents)}
                  {row.note ? ` · ${row.note.slice(0, 40)}` : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Name">
            <input required minLength={2} maxLength={80} placeholder="DC fast charger" value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Purchase date">
            <IndianDateInput required label="Purchase date" value={purchasedOn} onChange={setPurchasedOn} />
          </Field>
          <Field label="Cost (INR)">
            <RupeeInput required className="" aria-label="Cost in rupees" value={cost} onChange={setCost} />
          </Field>
          <Field label="Useful life (months)">
            <input inputMode="numeric" placeholder="Optional, like 60" value={lifeMonths} onChange={(event) => setLifeMonths(event.target.value)} />
          </Field>
          <Field label="Note" wide>
            <input maxLength={400} placeholder="Optional" value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <SheetActions
            saving={saving}
            onCancel={reset}
            actionLabel={editing ? "Save changes" : "Add asset"}
            actionIcon={editing ? "check" : "plus"}
          />
        </form>
      </BottomSheet>
    </div>
  );
}
