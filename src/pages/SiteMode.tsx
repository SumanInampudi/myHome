import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, upload, errorMessage } from "../api";
import { useAuth } from "../auth";
import { categoryIcon } from "../categoryIcon";
import { paymentIcon } from "../paymentIcon";
import { flyMoney } from "../components/ledger/moneyFlight";
import { PhoneNav } from "../components/PhoneNav";
import { ThemePicker } from "../components/ThemePicker";
import { BrandMark } from "../components/ui/BrandMark";
import { CategoryLabel } from "../components/NamedLabel";
import { Icon, IndianDateInput, RupeeInput, useTitle } from "../components/ui";
import { formatDateLong, money, paiseToInput, todayISO } from "../format";
import type { Expense, NamedOption } from "../types";
import { useLoad } from "../useLoad";

type ExpensePage = { entries: Expense[]; categories: NamedOption[]; paymentMethods: NamedOption[]; closedMonths: string[] };

const TYPE_CHIP_LIMIT = 3;

function paymentShort(name: string): string {
  const key = name.trim().toLowerCase();
  if (key === "bank transfer" || key === "bank") return "Bank";
  return name;
}

function amountToPaise(value: string): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100);
}

export function SiteMode() {
  const { user } = useAuth();
  const { data, error, reload } = useLoad(() => api<ExpensePage>("/api/expenses"));
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [spentOn, setSpentOn] = useState(todayISO);
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [showAllTypes, setShowAllTypes] = useState(false);
  const [newTypeOpen, setNewTypeOpen] = useState(false);
  const [newTypeName, setNewTypeName] = useState("");
  const [creatingType, setCreatingType] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const newTypeRef = useRef<HTMLInputElement>(null);
  useTitle("Quick add · My Pocket");

  const today = todayISO();
  const isToday = spentOn === today;
  const categories = useMemo(() => {
    const list = data?.categories ?? [];
    return [...list].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  }, [data]);
  const paymentMethods = data?.paymentMethods ?? [];
  const frequentTypes = useMemo(() => {
    const used = [...(data?.categories ?? [])]
      .filter((category) => category.entryCount > 0)
      .sort((a, b) => b.entryCount - a.entryCount || a.name.localeCompare(b.name));
    const pool = used.length > 0 ? used : categories;
    return pool.slice(0, TYPE_CHIP_LIMIT);
  }, [data?.categories, categories]);
  const typeChips = useMemo(() => {
    const base = showAllTypes ? categories : frequentTypes;
    const selected = categories.find((category) => category.id === categoryId);
    if (selected && !base.some((category) => category.id === selected.id)) return [selected, ...base];
    return base;
  }, [showAllTypes, categories, frequentTypes, categoryId]);
  const hiddenTypeCount = Math.max(0, categories.length - frequentTypes.length);
  const dayLines = useMemo(
    () =>
      (data?.entries ?? [])
        .filter((entry) => entry.spentOn === spentOn)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data?.entries, spentOn],
  );
  const dayTotal = dayLines.reduce((sum, entry) => sum + entry.amountCents, 0);
  const editing = editingId ? data?.entries.find((entry) => entry.id === editingId) ?? null : null;

  useEffect(() => {
    if (!data) return;
    if (categoryId && !data.categories.some((category) => category.id === categoryId)) {
      setCategoryId("");
    }
    if (paymentMethodId && !data.paymentMethods.some((method) => method.id === paymentMethodId)) {
      setPaymentMethodId("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally data-only
  }, [data]);

  useEffect(() => {
    if (newTypeOpen) newTypeRef.current?.focus({ preventScroll: true });
  }, [newTypeOpen]);

  function resetDraft(keepDate = true) {
    setEditingId(null);
    setAmount("");
    setNote("");
    setFile(null);
    setFileKey((key) => key + 1);
    setNewTypeOpen(false);
    setNewTypeName("");
    if (!keepDate) setSpentOn(todayISO());
  }

  async function lockExpense(entry: Expense) {
    if (entry.locked) return;
    if (!window.confirm("Lock this expense? It cannot be changed after that.")) return;
    setFormError("");
    try {
      if (editingId === entry.id) resetDraft(true);
      await api(`/api/expenses/${entry.id}/lock`, { method: "POST", body: "{}" });
      await reload({ silent: true });
    } catch (err) {
      setFormError(errorMessage(err, "Could not lock that expense."));
    }
  }

  function beginEdit(entry: Expense) {
    if (entry.locked) {
      setFormError("That expense is locked and cannot be changed.");
      return;
    }
    setFormError("");
    setSaved("");
    setEditingId(entry.id);
    setAmount(paiseToInput(entry.amountCents));
    setCategoryId(entry.categoryId);
    setPaymentMethodId(entry.paymentMethodId ?? "");
    setSpentOn(entry.spentOn);
    setNote(entry.note);
    setFile(null);
    setFileKey((key) => key + 1);
    formRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    window.setTimeout(() => amountRef.current?.focus({ preventScroll: true }), 80);
  }

  function findDuplicate(paise: number): Expense | undefined {
    return (data?.entries ?? []).find(
      (entry) =>
        entry.id !== editingId &&
        entry.spentOn === spentOn &&
        entry.categoryId === categoryId &&
        entry.amountCents === paise,
    );
  }

  async function createType() {
    const name = newTypeName.trim();
    if (name.length < 2) {
      setFormError("Enter a type name (at least 2 characters).");
      return;
    }
    setCreatingType(true);
    setFormError("");
    try {
      const created = await api<{ id: string; name: string }>("/api/expense-categories", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      setCategoryId(created.id);
      setNewTypeOpen(false);
      setNewTypeName("");
      setShowAllTypes(true);
      await reload({ silent: true });
    } catch (err) {
      setFormError(errorMessage(err, "Could not add that type."));
    } finally {
      setCreatingType(false);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!categoryId) {
      setFormError("Choose a type.");
      return;
    }
    if (!paymentMethodId) {
      setFormError("Choose a payment method.");
      return;
    }
    if (file && file.size > 5 * 1024 * 1024) {
      setFormError("Receipts must be 5 MB or smaller.");
      return;
    }
    const paise = amountToPaise(amount);
    if (paise == null) {
      setFormError("Enter an amount.");
      return;
    }
    const duplicate = findDuplicate(paise);
    if (duplicate) {
      const same = `${money(duplicate.amountCents)} · ${duplicate.categoryName}`;
      const when = isToday ? "today" : formatDateLong(spentOn);
      if (!window.confirm(`Already saved ${when}: ${same}. ${editingId ? "Save anyway?" : "Add anyway?"}`)) return;
    }
    setSaving(true);
    setFormError("");
    setSaved("");
    try {
      const entry = await api<Expense>(editingId ? `/api/expenses/${editingId}` : "/api/expenses", {
        method: editingId ? "PATCH" : "POST",
        body: JSON.stringify({ amount, spentOn, note, categoryId, paymentMethodId }),
      });
      const launch = amountRef.current?.getBoundingClientRect() ?? null;
      let receiptNote = "";
      if (file) {
        try {
          await upload(`/api/expenses/${entry.id}/receipt`, file);
        } catch (err) {
          receiptNote = ` The receipt did not upload: ${errorMessage(err)}`;
        }
      }
      const verb = editingId ? "Updated" : "Saved";
      setSaved(`${verb} ${money(entry.amountCents)} · ${entry.categoryName} · ${entry.paymentMethodName || "—"}.${receiptNote}`);
      resetDraft(true);
      await reload({ silent: true });
      setFlashId(entry.id);
      window.setTimeout(() => setFlashId((current) => (current === entry.id ? null : current)), 2400);
      if (launch && !editingId) flyMoney(launch, entry.amountCents, ["[data-site-total]"]);
      amountRef.current?.focus({ preventScroll: true });
    } catch (err) {
      setFormError(errorMessage(err, editingId ? "Could not save those changes." : "Could not save that expense."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="site-mode">
      <header className="site-top">
        <span className="site-brand">
          <BrandMark />
          My Pocket
        </span>
        <span className="site-user">{user?.name}</span>
        <ThemePicker />
        <Link to="/books" className="site-back" aria-label="Back to books" title="Back to books">
          <Icon name="back" />
          <span>Books</span>
        </Link>
      </header>
      {error ? <p className="site-alert">{error}</p> : null}
      <form id="site-expense-form" ref={formRef} className="site-form" onSubmit={(event) => void onSubmit(event)}>
        {editing ? (
          <p className="site-edit-banner">
            <span>
              Editing <CategoryLabel name={editing.categoryName} /> · {money(editing.amountCents)}
            </span>
            <button className="text-btn" type="button" onClick={() => resetDraft(true)}>
              Cancel
            </button>
          </p>
        ) : null}
        <section className="site-card" aria-label="Money">
          <h2>Money</h2>
          <div className="site-amount-pay">
            <label className="site-field site-amount-field">
              <span>Amount ₹</span>
              <RupeeInput ref={amountRef} required className="" value={amount} onChange={setAmount} />
            </label>
            <div className="site-pay-pick">
              <span className="site-chip-label">
                Payment <i aria-hidden="true">*</i>
              </span>
              {paymentMethods.length === 0 ? (
                <p className="site-file">No payment methods yet. Add one from Expenses.</p>
              ) : (
                <div className="site-type-chips site-pay-chips" role="group" aria-label="Payment method">
                  {paymentMethods.map((method) => {
                    const icon = paymentIcon(method.name);
                    return (
                      <button
                        key={method.id}
                        type="button"
                        className={paymentMethodId === method.id ? "on" : undefined}
                        aria-pressed={paymentMethodId === method.id}
                        aria-label={method.name}
                        title={method.name}
                        onClick={() => setPaymentMethodId(method.id)}
                      >
                        {icon ? <Icon name={icon} /> : null}
                        <small>{paymentShort(method.name)}</small>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>
        <section className="site-card" aria-label="Spend">
          <h2>Spend</h2>
          <div className="site-type-pick">
            <span className="site-chip-label">
              Type <i aria-hidden="true">*</i>
            </span>
            <div className="site-type-chips" role="group" aria-label="Expense type">
              {typeChips.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className={categoryId === category.id ? "on" : undefined}
                  aria-pressed={categoryId === category.id}
                  onClick={() => setCategoryId(category.id)}
                >
                  <Icon name={categoryIcon(category.name)} />
                  {category.name}
                </button>
              ))}
              {!showAllTypes && hiddenTypeCount > 0 ? (
                <button type="button" className="more" onClick={() => setShowAllTypes(true)}>
                  More
                </button>
              ) : null}
              {showAllTypes && hiddenTypeCount > 0 ? (
                <button type="button" className="more" onClick={() => setShowAllTypes(false)}>
                  Less
                </button>
              ) : null}
              <button
                type="button"
                className="more"
                aria-expanded={newTypeOpen}
                onClick={() => {
                  setNewTypeOpen((open) => !open);
                  setNewTypeName("");
                }}
              >
                + New
              </button>
            </div>
            {newTypeOpen ? (
              <div className="site-new-type">
                <input
                  ref={newTypeRef}
                  maxLength={80}
                  placeholder="e.g. Sand"
                  value={newTypeName}
                  disabled={creatingType}
                  aria-label="New type name"
                  onChange={(event) => setNewTypeName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void createType();
                    }
                  }}
                />
                <button className="site-btn ghost" type="button" disabled={creatingType} onClick={() => void createType()}>
                  {creatingType ? "…" : "Add"}
                </button>
              </div>
            ) : null}
          </div>
        </section>
        <section className="site-card" aria-label="Details">
          <h2>Details</h2>
          <div className="site-field">
            <span>Date</span>
            <IndianDateInput required label="Date" value={spentOn} onChange={setSpentOn} />
          </div>
          <label className="site-field">
            <span>Note</span>
            <input maxLength={400} placeholder="What was it for?" value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          <div className="site-receipt">
            <label className="site-btn ghost">
              Take photo
              <input key={`cam-${fileKey}`} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            </label>
            <label className="site-btn ghost">
              Choose file
              <input key={`file-${fileKey}`} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            </label>
            {file ? (
              <span className="site-file">{file.name}</span>
            ) : editing?.receiptName ? (
              <span className="site-file">{editing.receiptName}</span>
            ) : (
              <span className="site-file">No receipt yet</span>
            )}
          </div>
        </section>
        {formError ? <p className="site-alert">{formError}</p> : null}
        {saved ? <p className="site-saved">{saved}</p> : null}
        <button
          className="site-save"
          type="submit"
          disabled={saving || !categoryId || !paymentMethodId}
        >
          <Icon name="save" />
          {saving ? "Saving…" : "Save"}
        </button>
      </form>
      <section className="site-lines site-card">
        <h2>{isToday ? "Today's lines" : `${formatDateLong(spentOn)} lines`}</h2>
        <ul>
          <li className="site-total-row">
            <span>Total</span>
            <b data-site-total>{money(dayTotal)}</b>
          </li>
          {dayLines.length === 0 ? (
            <li className="site-empty-line">{isToday ? "Nothing yet today." : "Nothing on this date."}</li>
          ) : null}
          {dayLines.map((entry) => {
            const payIcon = paymentIcon(entry.paymentMethodName);
            return (
            <li key={entry.id} className={flashId === entry.id ? "flash" : undefined}>
              <div className="site-line">
                <span>
                  <span className="site-line-head">
                    <button
                      type="button"
                      className="site-line-open"
                      onClick={() => beginEdit(entry)}
                      aria-label={`${entry.locked ? "Locked" : "Edit"} ${entry.categoryName} ${money(entry.amountCents)}`}
                    >
                      <Icon name={categoryIcon(entry.categoryName)} />
                      <span className="site-line-name">{entry.categoryName}</span>
                    </button>
                    {payIcon ? (
                      <span className="site-tiny-icon" title={entry.paymentMethodName} aria-label={entry.paymentMethodName}>
                        <Icon name={payIcon} />
                      </span>
                    ) : null}
                    {entry.receiptName ? (
                      <span className="site-tiny-icon" title={entry.receiptName} aria-label="Receipt">
                        <Icon name="paperclip" />
                      </span>
                    ) : null}
                    {entry.locked ? (
                      <span className="site-tiny-icon lock-locked" title="Locked" aria-label="Locked">
                        <Icon name="lock" />
                      </span>
                    ) : (
                      <button
                        className="site-tiny-icon lock-open"
                        type="button"
                        aria-label="Lock"
                        title="Lock"
                        onClick={() => void lockExpense(entry)}
                      >
                        <Icon name="unlock" />
                      </button>
                    )}
                  </span>
                  <button type="button" className="site-line-open" onClick={() => beginEdit(entry)}>
                    <small className="site-line-meta">
                      {entry.note
                        ? !payIcon && entry.paymentMethodName
                          ? `${entry.paymentMethodName} · ${entry.note}`
                          : entry.note
                        : !payIcon && entry.paymentMethodName
                          ? entry.paymentMethodName
                          : "No note"}
                    </small>
                  </button>
                </span>
                <button type="button" className="site-line-amt" onClick={() => beginEdit(entry)}>
                  {money(entry.amountCents)}
                </button>
              </div>
            </li>
            );
          })}
        </ul>
      </section>
      <PhoneNav />
    </div>
  );
}
