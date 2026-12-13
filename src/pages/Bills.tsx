import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api";
import { confirmClosedMonth } from "../closedMonth";
import { EditActions } from "../components/ledger/RowActions";
import { Banner, Button, Icon, IndianDateInput, PageHeader, RupeeInput, useTitle } from "../components/ui";
import { entryHref } from "../entryLinks";
import { addMonths, formatDate, formatMonth, money, paiseToInput, todayISO } from "../format";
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
  useTitle("Bills · EvLeaf");

  const bills = [...(data?.bills ?? [])].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.dueOn.localeCompare(b.dueOn));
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
      setFormError(err instanceof ApiError ? err.message : "Could not save that bill.");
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
      setFormError(err instanceof ApiError ? err.message : "Could not update that bill.");
    }
  }

  async function remove(bill: Bill) {
    if (!window.confirm(`Remove the “${bill.name}” bill? Bills with payments can only be paused.`)) return;
    setFormError("");
    try {
      await api(`/api/bills/${bill.id}`, { method: "DELETE" });
      await reload();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not remove that bill.");
    }
  }

  function beginPay(bill: Bill) {
    setPaying(bill.id);
    setPaidOn(month === todayISO().slice(0, 7) ? todayISO() : bill.dueOn);
    setPaidAmount(paiseToInput(bill.amountCents));
    setFormError("");
  }

  async function pay(event: FormEvent, bill: Bill) {
    event.preventDefault();
    if (!confirmClosedMonth([paidOn], data?.closedMonths ?? [])) return;
    setSaving(true);
    setFormError("");
    try {
      await api(`/api/bills/${bill.id}/pay`, { method: "POST", body: JSON.stringify({ month, paidOn, amount: paidAmount }) });
      setPaying(null);
      setNotice(`${bill.name} marked paid. An expense was added under ${bill.categoryName}.`);
      await reload();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not mark that bill paid.");
    } finally {
      setSaving(false);
    }
  }

  const editor = (
    <form className="inline-form" onSubmit={(event) => void saveBill(event)}>
      <input className="grow" required minLength={2} maxLength={60} aria-label="Bill name" placeholder="Bill name, like Shop rent" value={name} onChange={(event) => setName(event.target.value)} />
      <select required aria-label="Expense type" value={categoryId || data?.categories[0]?.id || ""} onChange={(event) => setCategoryId(event.target.value)}>
        {data?.categories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </select>
      <RupeeInput required aria-label="Expected amount" value={amount} onChange={setAmount} />
      <label className="due-day">
        Due day
        <input type="number" min={1} max={31} required aria-label="Due day of month" value={dueDay} onChange={(event) => setDueDay(event.target.value)} />
      </label>
      <input aria-label="Vendor" placeholder="Vendor (optional)" maxLength={80} value={vendor} onChange={(event) => setVendor(event.target.value)} />
      <EditActions saving={saving} onCancel={reset} />
    </form>
  );

  return (
    <div className="page">
      <PageHeader
        title="Bills"
        lede={data ? `${formatMonth(data.month)} · ${money(dueTotal)} still to pay · ${money(paidTotal)} paid` : "Recurring bills and when they are due."}
        action={
          <div className="form-actions month-pick">
            <Button size="small" aria-label="Previous month" onClick={() => setMonth((value) => addMonths(value, -1))}>
              ‹
            </Button>
            <b>{formatMonth(month)}</b>
            <Button size="small" aria-label="Next month" onClick={() => setMonth((value) => addMonths(value, 1))}>
              ›
            </Button>
            <Button
              tone="primary"
              onClick={() => {
                reset();
                setAdding(true);
              }}
              disabled={adding}
            >
              <Icon name="plus" /> New bill
            </Button>
          </div>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {formError ? <Banner tone="error">{formError}</Banner> : null}
      {notice ? <Banner tone="ok">{notice}</Banner> : null}
      <div className="table-card panel compact-card">
        {adding ? <div className="editor-band">{editor}</div> : null}
        {loading && !data ? <p className="empty">Loading bills…</p> : null}
        {data && bills.length === 0 && !adding ? <p className="empty">No bills yet. Add rent, power, internet, or anything that repeats each month.</p> : null}
        {bills.length > 0 ? (
          <table className="ledger compact">
            <thead>
              <tr>
                <th>Bill</th>
                <th>Due</th>
                <th>Status</th>
                <th className="amount">Amount</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {bills.map((bill) =>
                editing === bill.id ? (
                  <tr key={bill.id} className="editor-row">
                    <td colSpan={5}>{editor}</td>
                  </tr>
                ) : (
                  <tr key={bill.id} className={`bill-${bill.status}`}>
                    <td data-label="Bill">
                      {bill.name}
                      <span className="note">
                        {bill.categoryName}
                        {bill.vendor ? ` · ${bill.vendor}` : ""}
                      </span>
                    </td>
                    <td data-label="Due">{formatDate(bill.dueOn)}</td>
                    <td data-label="Status">
                      <span className={`status-chip ${bill.status}`}>{statusText[bill.status]}</span>
                      {bill.payment ? (
                        <span className="note">
                          <Link className="text-link" to={entryHref("expense", bill.payment.expenseId)}>
                            {formatDate(bill.payment.paidOn)} · {bill.payment.paidByName}
                          </Link>
                        </span>
                      ) : null}
                    </td>
                    <td className="amount" data-label="Amount">
                      {money(bill.payment?.amountCents ?? bill.amountCents)}
                    </td>
                    <td className="actions" data-label="">
                      {paying === bill.id ? (
                        <form className="inline-form pay-form" onSubmit={(event) => void pay(event, bill)}>
                          <IndianDateInput required label="Paid on" value={paidOn} onChange={setPaidOn} />
                          <RupeeInput required aria-label="Amount paid" value={paidAmount} onChange={setPaidAmount} />
                          <EditActions saving={saving} onCancel={() => setPaying(null)} />
                        </form>
                      ) : (
                        <div className="row-actions">
                          {!bill.payment && bill.active ? (
                            <Button size="small" tone="primary" onClick={() => beginPay(bill)}>
                              Mark paid
                            </Button>
                          ) : null}
                          <Button size="small" onClick={() => void setActive(bill, !bill.active)}>
                            {bill.active ? "Pause" : "Resume"}
                          </Button>
                          <button className="icon-btn" type="button" aria-label={`Edit ${bill.name}`} onClick={() => beginEdit(bill)}>
                            <Icon name="pencil" />
                          </button>
                          <button className="icon-btn danger" type="button" aria-label={`Remove ${bill.name}`} onClick={() => void remove(bill)}>
                            <Icon name="trash" />
                          </button>
                        </div>
                      )}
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
