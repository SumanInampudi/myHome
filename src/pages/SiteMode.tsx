import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import mark from "../../brand/archive/logo-icon.svg";
import { api, ApiError, upload } from "../api";
import { useAuth } from "../auth";
import { flyMoney } from "../components/ledger/moneyFlight";
import { IndianDateInput, RupeeInput, useTitle } from "../components/ui";
import { formatDate, money, todayISO } from "../format";
import type { Expense, NamedOption } from "../types";
import { useLoad } from "../useLoad";

type ExpensePage = { entries: Expense[]; categories: NamedOption[]; closedMonths: string[] };

export function SiteMode() {
  const { user } = useAuth();
  const { data, error, reload } = useLoad(() => api<ExpensePage>("/api/expenses"));
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [spentOn, setSpentOn] = useState(todayISO);
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState("");
  const amountRef = useRef<HTMLInputElement>(null);
  useTitle("Site mode · EvLeaf");

  const today = todayISO();
  const categories = useMemo(() => {
    const list = data?.categories ?? [];
    return [...list].sort((a, b) => b.entryCount - a.entryCount || a.name.localeCompare(b.name));
  }, [data]);
  const todays = (data?.entries ?? []).filter((entry) => entry.spentOn === today);
  const todayTotal = todays.reduce((sum, entry) => sum + entry.amountCents, 0);

  useEffect(() => {
    if (!categoryId && categories[0]) setCategoryId(categories[0].id);
  }, [categories, categoryId]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (file && file.size > 5 * 1024 * 1024) {
      setFormError("Receipts must be 5 MB or smaller.");
      return;
    }
    setSaving(true);
    setFormError("");
    setSaved("");
    try {
      const entry = await api<Expense>("/api/expenses", {
        method: "POST",
        body: JSON.stringify({ amount, spentOn, note, categoryId }),
      });
      const launch = amountRef.current?.getBoundingClientRect() ?? null;
      let receiptNote = "";
      if (file) {
        try {
          await upload(`/api/expenses/${entry.id}/receipt`, file);
        } catch (err) {
          receiptNote = err instanceof ApiError ? ` The receipt did not upload: ${err.message}` : " The receipt did not upload.";
        }
      }
      setSaved(`Saved ${money(entry.amountCents)} · ${entry.categoryName}.${receiptNote}`);
      setAmount("");
      setNote("");
      setFile(null);
      setFileKey((key) => key + 1);
      await reload();
      if (launch && entry.spentOn === today) flyMoney(launch, entry.amountCents, ["[data-site-total]"]);
      amountRef.current?.focus({ preventScroll: true });
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not save that expense.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="site-mode">
      <header className="site-top">
        <span className="site-brand">
          <img src={mark} alt="" />
          EvLeaf site
        </span>
        <span className="site-user">{user?.name}</span>
        <Link to="/books" className="site-back">
          Back to books
        </Link>
      </header>
      <section className="site-today" aria-live="polite">
        <span>Spent today · {formatDate(today)}</span>
        <strong data-site-total>{money(todayTotal)}</strong>
        <small>
          {todays.length} {todays.length === 1 ? "line" : "lines"}
        </small>
      </section>
      {error ? <p className="site-alert">{error}</p> : null}
      <form className="site-form" onSubmit={(event) => void onSubmit(event)}>
        <label className="site-field">
          <span>Amount ₹</span>
          <RupeeInput ref={amountRef} required className="" value={amount} onChange={setAmount} />
        </label>
        <fieldset className="site-types">
          <legend>Type</legend>
          {categories.map((category) => (
            <label key={category.id} className={categoryId === category.id ? "on" : undefined}>
              <input type="radio" name="site-type" value={category.id} checked={categoryId === category.id} onChange={() => setCategoryId(category.id)} />
              {category.name}
            </label>
          ))}
        </fieldset>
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
          {file ? <span className="site-file">{file.name}</span> : <span className="site-file">No receipt yet</span>}
        </div>
        {formError ? <p className="site-alert">{formError}</p> : null}
        {saved ? <p className="site-saved">{saved}</p> : null}
        <button className="site-btn primary" type="submit" disabled={saving || !categoryId}>
          {saving ? "Saving…" : "Add expense"}
        </button>
      </form>
      <section className="site-lines">
        <h2>Today's lines</h2>
        {todays.length === 0 ? <p>Nothing yet today.</p> : null}
        <ul>
          {todays.map((entry) => (
            <li key={entry.id}>
              <span>
                {entry.categoryName}
                {entry.note ? <small>{entry.note}</small> : null}
              </span>
              <b>{money(entry.amountCents)}</b>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
