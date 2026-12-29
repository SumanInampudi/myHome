import { useDeferredValue, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { PeekList, PeekRow } from "../components/PeekList";
import { Banner, Button, Icon, PageHeader, useTitle, Skeleton } from "../components/ui";
import type { IconName } from "../components/ui/Icon";
import { formatDate, money } from "../format";
import { useLoad } from "../useLoad";

type Kind = "expense" | "income" | "owed" | "owe" | "fund";
type Hit = { kind: Kind; id: string; day: string; amountCents: number; label: string; note: string; meta: string; link: string };

const KINDS: { id: Kind | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "expense", label: "Expenses" },
  { id: "income", label: "Income" },
  { id: "owed", label: "Owed to me" },
  { id: "owe", label: "I owe" },
  { id: "fund", label: "Investments" },
];
const KIND_ICONS: Record<Kind, IconName> = { expense: "cash", income: "bank", owed: "labour", owe: "owe", fund: "invest" };

export function Search() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [typed, setTyped] = useState(() => params.get("q") ?? "");
  const query = useDeferredValue(typed).trim();
  const kind = (KINDS.some((option) => option.id === params.get("in")) ? params.get("in") : "all") as Kind | "all";
  const input = useRef<HTMLInputElement>(null);
  const found = useLoad(
    () => (query ? api<{ hits: Hit[]; total: number }>(`/api/search?q=${encodeURIComponent(query)}`) : Promise.resolve({ hits: [], total: 0 })),
    query,
  );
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

  const hits = found.data?.hits ?? [];
  const counts: Record<Kind | "all", number> = { all: hits.length, expense: 0, income: 0, owed: 0, owe: 0, fund: 0 };
  for (const hit of hits) counts[hit.kind] += 1;
  const shown = hits.filter((hit) => kind === "all" || hit.kind === kind);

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

      {found.error ? <Banner tone="error">{found.error}</Banner> : null}
      {!query ? (
        <p className="empty search-hint">Try an amount like 4500, a word from a note like “plumber”, a type like “Groceries”, or a person’s name.</p>
      ) : found.loading && !found.data ? (
        <Skeleton label="Searching…" />
      ) : hits.length === 0 ? (
        <p className="empty">Nothing matches “{query}”.</p>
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
            {shown.map((hit) => (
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
          {(found.data?.total ?? 0) > hits.length ? <p className="empty">Showing the first {hits.length} of {found.data?.total}. Add another word to narrow it down.</p> : null}
        </>
      )}
    </div>
  );
}
