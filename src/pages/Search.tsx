import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { PeekList, PeekRow } from "../components/PeekList";
import { Banner, Button, Icon, PageHeader, useTitle } from "../components/ui";
import type { IconName } from "../components/ui/Icon";
import { formatDate, formatDateLong, money } from "../format";
import type { Expense, Revenue } from "../types";
import { useLoad } from "../useLoad";

type Owed = { id: string; personName: string; amountCents: number; remainingCents: number; settled: boolean; note: string };
type Lent = Owed & { lentOn: string };
type Borrowed = Owed & { borrowedOn: string };

type Kind = "expense" | "income" | "owed" | "owe" | "fund";
type Hit = { kind: Kind; id: string; day: string; amountCents: number; label: string; note: string; meta: string; link: string; score: number };

const KINDS: { id: Kind | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "expense", label: "Expenses" },
  { id: "income", label: "Income" },
  { id: "owed", label: "Owed to me" },
  { id: "owe", label: "I owe" },
  { id: "fund", label: "Investments" },
];
const KIND_ICONS: Record<Kind, IconName> = { expense: "cash", income: "bank", owed: "labour", owe: "owe", fund: "invest" };
const SHOW_AT_MOST = 100;

/** 3 = the amount itself, 2 = a word in the entry, 1 = digits inside the amount or date, 0 = no match. */
function scoreOf(query: string, amountCents: number, day: string, words: (string | null | undefined)[]): number {
  const text = query.trim().toLowerCase();
  if (!text) return 0;
  const typed = text.replace(/[₹,\s]/g, "").replace(/^rs\.?/, "");
  const rupees = (amountCents / 100).toFixed(2);
  if (/^\d+(\.\d{1,2})?$/.test(typed) && Number(typed) * 100 === amountCents) return 3;
  const haystack = [...words, day, formatDate(day), formatDateLong(day), rupees, String(Math.round(amountCents / 100))].join(" ").toLowerCase();
  if (haystack.includes(text)) return 2;
  const digits = text.replace(/\D/g, "");
  if (digits.length >= 2 && (rupees.replace(/\D/g, "").includes(digits) || day.replace(/\D/g, "").includes(digits))) return 1;
  return 0;
}

function focusLink(page: string, id: string, day?: string): string {
  return `${page}?${new URLSearchParams(day ? { focus: id, day } : { focus: id })}`;
}

function owedMeta(entry: Owed, verb: string): string {
  return entry.settled ? `${verb} · settled` : `${verb} · ${money(entry.remainingCents)} left`;
}

function payMeta(entry: { paymentMethodName: string; accountId: string; accountName: string }): string {
  const bank = entry.accountId !== "cash" && entry.accountName && entry.accountName !== entry.paymentMethodName ? entry.accountName : "";
  return [entry.paymentMethodName, bank].filter(Boolean).join(" · ");
}

export function Search() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [typed, setTyped] = useState(() => params.get("q") ?? "");
  const query = useDeferredValue(typed);
  const kind = (KINDS.some((option) => option.id === params.get("in")) ? params.get("in") : "all") as Kind | "all";
  const input = useRef<HTMLInputElement>(null);
  const expenses = useLoad(() => api<{ entries: Expense[] }>("/api/expenses"));
  const incomes = useLoad(() => api<{ entries: Revenue[] }>("/api/revenues"));
  const lent = useLoad(() => api<{ entries: Lent[] }>("/api/receivables"));
  const borrowed = useLoad(() => api<{ entries: Borrowed[] }>("/api/payables"));
  const funds = useLoad(() => api<{ funds: { name: string; entries: { id: string; kind: "buy" | "sell"; movedOn: string; amountCents: number; note: string; accountName: string | null }[] }[] }>("/api/funds"));
  useTitle("Search · My Pocket");

  useEffect(() => {
    input.current?.focus();
  }, []);

  function set(key: string, value: string) {
    if (key === "q") setTyped(value);
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  }

  const hits = useMemo(() => {
    if (!query.trim()) return [];
    const all: Hit[] = [
      ...(expenses.data?.entries ?? []).map((entry) => ({
        kind: "expense" as const,
        id: entry.id,
        day: entry.spentOn,
        amountCents: entry.amountCents,
        label: entry.categoryName,
        note: entry.note,
        meta: payMeta(entry),
        link: focusLink("/books/expenses", entry.id, entry.spentOn),
        score: scoreOf(query, entry.amountCents, entry.spentOn, [entry.note, entry.categoryName, entry.paymentMethodName, entry.accountName, entry.receiptName]),
      })),
      ...(incomes.data?.entries ?? []).map((entry) => ({
        kind: "income" as const,
        id: entry.id,
        day: entry.receivedOn,
        amountCents: entry.amountCents,
        label: entry.componentName,
        note: entry.note,
        meta: payMeta(entry),
        link: focusLink("/books/revenue", entry.id, entry.receivedOn),
        score: scoreOf(query, entry.amountCents, entry.receivedOn, [entry.note, entry.componentName, entry.paymentMethodName, entry.accountName]),
      })),
      ...(lent.data?.entries ?? []).map((entry) => ({
        kind: "owed" as const,
        id: entry.id,
        day: entry.lentOn,
        amountCents: entry.amountCents,
        label: entry.personName,
        note: entry.note,
        meta: owedMeta(entry, "Lent"),
        link: focusLink("/books/receivables", entry.id),
        score: scoreOf(query, entry.amountCents, entry.lentOn, [entry.note, entry.personName]),
      })),
      ...(borrowed.data?.entries ?? []).map((entry) => ({
        kind: "owe" as const,
        id: entry.id,
        day: entry.borrowedOn,
        amountCents: entry.amountCents,
        label: entry.personName,
        note: entry.note,
        meta: owedMeta(entry, "Borrowed"),
        link: focusLink("/books/payables", entry.id),
        score: scoreOf(query, entry.amountCents, entry.borrowedOn, [entry.note, entry.personName]),
      })),
      ...(funds.data?.funds ?? []).flatMap((fund) =>
        fund.entries.map((entry) => ({
          kind: "fund" as const,
          id: entry.id,
          day: entry.movedOn,
          amountCents: entry.amountCents,
          label: fund.name,
          note: entry.note,
          meta: entry.kind === "buy" ? "Bought" : "Sold",
          link: "/books/investments",
          score: scoreOf(query, entry.amountCents, entry.movedOn, [entry.note, fund.name, entry.accountName, entry.kind === "buy" ? "bought" : "sold"]),
        })),
      ),
    ];
    return all.filter((hit) => hit.score > 0).sort((a, b) => b.score - a.score || (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  }, [query, expenses.data, incomes.data, lent.data, borrowed.data, funds.data]);

  const counts: Record<Kind | "all", number> = { all: hits.length, expense: 0, income: 0, owed: 0, owe: 0, fund: 0 };
  for (const hit of hits) counts[hit.kind] += 1;
  const shown = hits.filter((hit) => kind === "all" || hit.kind === kind);
  const loading = !expenses.data || !incomes.data || !lent.data || !borrowed.data || !funds.data;
  const error = expenses.error || incomes.error || lent.error || borrowed.error || funds.error;

  return (
    <div className="page">
      <PageHeader back="/books" title="Search" lede="Find any expense, income, investment, or money lent or borrowed." />
      <label className="search-box">
        <Icon name="search" />
        <input
          ref={input}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          aria-label="Search"
          placeholder="Amount, note, type or name"
          value={typed}
          onChange={(event) => set("q", event.target.value)}
        />
        {typed ? (
          <button
            type="button"
            className="search-clear"
            aria-label="Clear search"
            onClick={() => {
              set("q", "");
              input.current?.focus();
            }}
          >
            <Icon name="x" />
          </button>
        ) : null}
      </label>

      {error ? <Banner tone="error">{error}</Banner> : null}
      {!query.trim() ? (
        <p className="empty search-hint">Try an amount like 4500, a word from a note like “plumber”, a type like “Groceries”, or a person’s name.</p>
      ) : loading ? (
        <p className="empty">Searching…</p>
      ) : hits.length === 0 ? (
        <p className="empty">Nothing matches “{query.trim()}”.</p>
      ) : (
        <>
          <div className="report-menu" role="group" aria-label="Show">
            {KINDS.filter((option) => option.id === kind || counts[option.id] > 0).map((option) => (
              <Button key={option.id} size="small" pressed={kind === option.id} onClick={() => set("in", option.id === "all" ? "" : option.id)}>
                {option.label} ({counts[option.id]})
              </Button>
            ))}
          </div>
          <PeekList>
            {shown.slice(0, SHOW_AT_MOST).map((hit) => (
              <PeekRow
                key={`${hit.kind}-${hit.id}`}
                lead={<Icon name={KIND_ICONS[hit.kind]} />}
                title={hit.note ? `${hit.label} · ${hit.note}` : hit.label}
                meta={[formatDate(hit.day), hit.meta].filter(Boolean).join(" · ")}
                value={money(hit.amountCents)}
                onOpen={() => navigate(hit.link)}
              />
            ))}
          </PeekList>
          {shown.length > SHOW_AT_MOST ? <p className="empty">Showing the first {SHOW_AT_MOST} of {shown.length}. Add another word to narrow it down.</p> : null}
        </>
      )}
    </div>
  );
}
