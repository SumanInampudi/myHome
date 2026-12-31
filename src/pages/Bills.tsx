import { PersonName } from "../components/Avatar";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "../api";
import { askConfirm } from "../confirm";
import { confirmClosedMonth } from "../closedMonth";
import { ListFind } from "../components/ListFind";
import { DetailList, PeekList, PeekRow } from "../components/PeekList";
import { Banner, BottomSheet, Button, Icon, IndianDateInput, PageHeader, RupeeInput, SheetActions, useTitle, Skeleton } from "../components/ui";
import { CategoryLabel } from "../components/NamedLabel";
import { categoryIcon } from "../categoryIcon";
import { entryHref } from "../entryLinks";
import { addMonths, formatDateLong, formatMonthLong, money, moneyPlain, paiseToInput, todayISO } from "../format";
import { matchesFind } from "../listFind";
import { swipeBtn } from "../listSwipe";
import type { Bill, BillStatus } from "../types";
import { useLoad } from "../useLoad";

type BillPage = { month: string; today: string; bills: Bill[]; categories: { id: string; name: string }[]; closedMonths: string[] };

const statusText: Record<BillStatus, string> = {
  overdue: "Overdue",
  "due-week": "Due this week",
  upcoming: "Upcoming",
  paid: "Paid",
  paused: "Paused",
};

const order: BillStatus[] = ["overdue", "due-week", "upcoming", "paid", "paused"];

export function Bills() {
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const { data, error, loading, reload } = useLoad(() => api<BillPage>(`/api/bills?month=${month}`), month);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDay, setDueDay] = useState("1");
  const [vendor, setVendor] = useState("");
  const [paying, setPaying] = useState<string | null>(null);
  const [paidOn, setPaidOn] = useState(todayISO);
  const [paidAmount, setPaidAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [find, setFind] = useState("");
  useTitle("Bills · My Pocket");

  const bills = [...(data?.bills ?? [])].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.dueOn.localeCompare(b.dueOn));
  const shownBills = bills.filter((bill) => matchesFind(find, [bill.name, bill.vendor, bill.categoryName, bill.dueOn, statusText[bill.status], moneyPlain(bill.amountCents)]));
  const dueTotal = bills.filter((bill) => bill.status !== "paid" && bill.status !== "paused").reduce((sum, bill) => sum + bill.amountCents, 0);
  const paidTotal = bills.filter((bill) => bill.payment).reduce((sum, bill) => sum + (bill.payment?.amountCents ?? 0), 0);

  function reset() {
    setEditing(null);
    setAdding(false);
    setName("");
    setAmount("");
    setDueDay("1");
    setVendor("");
    setCategoryId(data?.categories[0]?.id ?? "");
    setFormError("");
  }

  function beginEdit(bill: Bill) {
    setDetailId(null);
    setPaying(null);
    setAdding(false);
    setEditing(bill.id);
    setName(bill.name);
    setCategoryId(bill.categoryId);
    setAmount(paiseToInput(bill.amountCents));
    setDueDay(String(bill.dueDay));
    setVendor(bill.vendor ?? "");
    setFormError("");
  }

  async function saveBill(event: FormEvent) {
    event.preventDefault();
    const active = editing ? (bills.find((bill) => bill.id === editing)?.active ?? true) : true;
    setSaving(true);
    setFormError("");
    try {
      await api(editing ? `/api/bills/${editing}` : "/api/bills", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({ name, categoryId: categoryId || data?.categories[0]?.id, amount, dueDay, vendor, active }),
      });
      reset();
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not save that bill."));
    } finally {
      setSaving(false);
    }
  }

  async function setActive(bill: Bill, active: boolean) {
    setFormError("");
    try {
      await api(`/api/bills/${bill.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: bill.name, categoryId: bill.categoryId, amount: paiseToInput(bill.amountCents), dueDay: bill.dueDay, vendor: bill.vendor, active }),
      });
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not update that bill."));
    }
  }

  async function remove(bill: Bill) {
    if (!(await askConfirm({ title: "Remove bill", message: `Remove the “${bill.name}” bill? Bills with payments can only be paused.`, confirmLabel: "Remove", danger: true }))) return;
    setFormError("");
    try {
      await api(`/api/bills/${bill.id}`, { method: "DELETE" });
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not remove that bill."));
    }
  }

  function beginPay(bill: Bill) {
    setDetailId(null);
    setAdding(false);
    setEditing(null);
    setPaying(bill.id);
    setPaidOn(month === todayISO().slice(0, 7) ? todayISO() : bill.dueOn);
    setPaidAmount(paiseToInput(bill.amountCents));
    setFormError("");
  }

  function closePay() {
    setPaying(null);
    setFormError("");
  }

  const payingBill = bills.find((bill) => bill.id === paying) ?? null;
  const detail = bills.find((bill) => bill.id === detailId) ?? null;
  const billSheetOpen = adding || Boolean(editing);

  async function pay(event: FormEvent, bill: Bill) {
    event.preventDefault();
    if (!(await confirmClosedMonth([paidOn], data?.closedMonths ?? []))) return;
    setSaving(true);
    setFormError("");
    try {
      await api(`/api/bills/${bill.id}/pay`, { method: "POST", body: JSON.stringify({ month, paidOn, amount: paidAmount }) });
      setPaying(null);
      setNotice(`${bill.name} marked paid. An expense was added under ${bill.categoryName}.`);
      await reload();
    } catch (err) {
      setFormError(errorMessage(err, "Could not mark that bill paid."));
    } finally {
      setSaving(false);
    }
  }

  const editor = (
    <form className="sheet-stack" onSubmit={(event) => void saveBill(event)}>
      <label className="exp-field">
        <span>Bill name</span>
        <input required minLength={2} maxLength={60} aria-label="Bill name" placeholder="Shop rent" value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="exp-field">
        <span>Expense type</span>
        <div className="lookup-select">
          {(() => {
            const selected = data?.categories.find((category) => category.id === (categoryId || data?.categories[0]?.id));
            return selected ? <Icon name={categoryIcon(selected.name)} /> : null;
          })()}
          <select required aria-label="Expense type" value={categoryId || data?.categories[0]?.id || ""} onChange={(event) => setCategoryId(event.target.value)}>
            {data?.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
      </label>
      <label className="exp-field">
        <span>Expected amount</span>
        <RupeeInput required aria-label="Expected amount" value={amount} onChange={setAmount} />
      </label>
      <label className="exp-field due-day">
        <span>Due day</span>
        <input type="number" min={1} max={31} required aria-label="Due day of month" value={dueDay} onChange={(event) => setDueDay(event.target.value)} />
      </label>
      <label className="exp-field">
        <span>Vendor</span>
        <input aria-label="Vendor" placeholder="Optional" maxLength={80} value={vendor} onChange={(event) => setVendor(event.target.value)} />
      </label>
      <SheetActions
        saving={saving}
        onCancel={reset}
        actionLabel={editing ? "Save changes" : "Add bill"}
        actionIcon={editing ? "check" : "plus"}
      />
    </form>
  );

  return (
    <div className="page">
      <PageHeader
        back="/books"
        title="Bills"
        lede={data ? `${formatMonthLong(data.month)} · ${money(dueTotal)} still to pay · ${money(paidTotal)} paid` : "Recurring bills and when they are due."}
        action={
          <div className="form-actions month-pick">
            <Button size="small" aria-label="Previous month" onClick={() => setMonth((value) => addMonths(value, -1))}>
              <Icon name="prev" />
            </Button>
            <b>{formatMonthLong(month)}</b>
            <Button size="small" aria-label="Next month" onClick={() => setMonth((value) => addMonths(value, 1))}>
              <Icon name="next" />
            </Button>
            <Button
              tone="primary"
              className="btn-icon"
              onClick={() => {
                reset();
                setAdding(true);
              }}
              disabled={adding}
              aria-label="New bill"
              title="New bill"
            >
              <Icon name="plus" />
            </Button>
          </div>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {formError && !billSheetOpen && !paying ? <Banner tone="error">{formError}</Banner> : null}
      {notice ? <Banner tone="ok">{notice}</Banner> : null}
      {loading && !data ? <Skeleton label="Loading bills…" /> : null}
      {data && bills.length === 0 && !adding ? <p className="empty">No bills yet. Add rent, power, internet, or anything that repeats each month.</p> : null}
      {bills.length > 0 ? <ListFind value={find} onChange={setFind} placeholder="Find bill, vendor, or type" label="Find bills" /> : null}
      {bills.length > 0 && shownBills.length === 0 ? <p className="empty">Nothing matches that find.</p> : null}
      {shownBills.length > 0 ? (
        <PeekList swipe>
          {shownBills.map((bill) => (
            <PeekRow
              key={bill.id}
              title={bill.name}
              meta={statusText[bill.status]}
              value={money(bill.payment?.amountCents ?? bill.amountCents)}
              onOpen={() => setDetailId(bill.id)}
              swipeId={`bill-${bill.id}`}
              swipeStart={!bill.payment && bill.active ? [swipeBtn("pay", "Paid", "check", "pay", () => beginPay(bill))] : []}
              swipeEnd={[
                swipeBtn("pause", bill.active ? "Pause" : "Resume", bill.active ? "pause" : "play", "pause", () => void setActive(bill, !bill.active)),
                swipeBtn("edit", "Edit", "pencil", "edit", () => beginEdit(bill)),
              ]}
            />
          ))}
        </PeekList>
      ) : null}

      <BottomSheet open={Boolean(detail)} title={detail?.name ?? "Bill"} dialog onClose={() => setDetailId(null)}>
        {detail ? (
          <div className="detail-sheet">
            <DetailList
              rows={[
                { label: "Due", value: formatDateLong(detail.dueOn) },
                { label: "Status", value: <span className={`status-chip ${detail.status}`}>{statusText[detail.status]}</span> },
                { label: "Amount", value: money(detail.payment?.amountCents ?? detail.amountCents) },
                { label: "Type", value: <CategoryLabel name={detail.categoryName} /> },
                { label: "Vendor", value: detail.vendor || "—" },
                {
                  label: "Payment",
                  value: detail.payment ? (
                    <Link className="text-link" to={entryHref("expense", detail.payment.expenseId)}>
                      {formatDateLong(detail.payment.paidOn)} · <PersonName name={detail.payment.paidByName} />
                    </Link>
                  ) : (
                    "Not paid"
                  ),
                },
              ]}
            />
            <div className="detail-actions">
              {!detail.payment && detail.active ? (
                <button className="icon-btn" type="button" aria-label={`Mark ${detail.name} paid`} title="Mark paid" onClick={() => beginPay(detail)}>
                  <Icon name="check" />
                </button>
              ) : null}
              <button
                className="icon-btn"
                type="button"
                aria-label={detail.active ? `Pause ${detail.name}` : `Resume ${detail.name}`}
                title={detail.active ? "Pause" : "Resume"}
                onClick={() => void setActive(detail, !detail.active)}
              >
                <Icon name={detail.active ? "pause" : "play"} />
              </button>
              <button className="icon-btn" type="button" aria-label={`Edit ${detail.name}`} title="Edit" onClick={() => beginEdit(detail)}>
                <Icon name="pencil" />
              </button>
              <button className="icon-btn danger" type="button" aria-label={`Remove ${detail.name}`} title="Remove" onClick={() => void remove(detail)}>
                <Icon name="trash" />
              </button>
            </div>
          </div>
        ) : null}
      </BottomSheet>

      <BottomSheet open={billSheetOpen} title={editing ? "Edit bill" : "New bill"} onClose={reset}>
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        {editor}
      </BottomSheet>

      <BottomSheet
        open={Boolean(payingBill)}
        title={payingBill ? `Mark paid · ${payingBill.name}` : "Mark paid"}
        onClose={closePay}
      >
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        {payingBill ? (
          <form className="sheet-stack" onSubmit={(event) => void pay(event, payingBill)}>
            <label className="exp-field">
              <span>Paid on</span>
              <IndianDateInput required label="Paid on" value={paidOn} onChange={setPaidOn} />
            </label>
            <label className="exp-field">
              <span>Amount paid</span>
              <RupeeInput required aria-label="Amount paid" value={paidAmount} onChange={setPaidAmount} />
            </label>
            <SheetActions saving={saving} onCancel={closePay} actionLabel="Mark paid" actionIcon="check" />
          </form>
        ) : null}
      </BottomSheet>
    </div>
  );
}
