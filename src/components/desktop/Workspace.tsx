import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { api, DATA_CHANGED } from "../../api";
import { money } from "../../format";
import { useAmountDisplay } from "../../hideAmounts";
import { useReminders } from "../../reminders";
import { Icon } from "../ui/Icon";
import type { IconName } from "../ui/Icon";
import { DockContext } from "./dock";

type Overview = {
  cashCents: number;
  bankCents: number;
  expensesCents: number;
  owedCents: number;
  dueCents: number;
  investedCents: number;
};

type Item = { to: string; label: string; icon: IconName; end?: boolean };

const GROUPS: { title: string; items: Item[] }[] = [
  { title: "", items: [{ to: "/books", label: "Home", icon: "home", end: true }] },
  {
    title: "Money",
    items: [
      { to: "/books/expenses", label: "Expenses", icon: "cash" },
      { to: "/books/revenue", label: "Income", icon: "bank" },
      { to: "/books/cash", label: "Cash & bank", icon: "wallet" },
      { to: "/books/investments", label: "Investments", icon: "invest" },
      { to: "/books/receivables", label: "Owed to me", icon: "labour" },
      { to: "/books/payables", label: "I owe", icon: "owe" },
      { to: "/books/reports", label: "Reports", icon: "chart" },
    ],
  },
  {
    title: "Daily",
    items: [
      { to: "/books/review", label: "Review", icon: "flag" },
      { to: "/books/receipts", label: "Receipts", icon: "paperclip" },
      { to: "/books/bills", label: "Bills", icon: "calendar" },
      { to: "/books/reminders", label: "Reminders", icon: "bell" },
    ],
  },
  {
    title: "Records",
    items: [
      { to: "/books/documents", label: "Documents", icon: "document" },
      { to: "/books/assets", label: "Assets", icon: "equipment" },
      { to: "/books/revenue-components", label: "Income types", icon: "tag" },
      { to: "/books/search", label: "Search", icon: "search" },
    ],
  },
  {
    title: "Account",
    items: [
      { to: "/books/logins", label: "Signed-in devices", icon: "person" },
      { to: "/books/settings", label: "Settings", icon: "settings" },
      { to: "/books/help", label: "Help", icon: "help" },
    ],
  },
];

const ADD: Item[] = [
  { to: "/books/expenses", label: "Expense", icon: "cash" },
  { to: "/books/revenue", label: "Income", icon: "bank" },
  { to: "/books/investments", label: "Investment", icon: "invest" },
];

export function WorkspaceTools() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  function search(event: FormEvent) {
    event.preventDefault();
    const text = query.trim();
    if (text) navigate(`/books/search?${new URLSearchParams({ q: text })}`, { state: { search: text } });
    else navigate("/books/search");
    setQuery("");
  }

  return (
    <div className="desk-tools">
      <form className="desk-search" role="search" onSubmit={search}>
        <Icon name="search" />
        <input type="search" aria-label="Search the books" placeholder="Search amount, note, or name" value={query} onChange={(event) => setQuery(event.target.value)} />
      </form>
      <div className="desk-add" ref={root}>
        <button type="button" className="btn primary small" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          <Icon name="plus" /> Add entry
        </button>
        {open ? (
          <div className="desk-menu" role="menu">
            {ADD.map((item) => (
              <button
                key={item.to}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  navigate(`${item.to}?new=1`);
                }}
              >
                <Icon name={item.icon} /> {item.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Workspace({ refresh, children }: { refresh: number; children: ReactNode }) {
  const { pathname } = useLocation();
  const reminders = useReminders().data;
  const [overview, setOverview] = useState<Overview | null>(null);
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const main = useRef<HTMLElement>(null);
  useAmountDisplay();

  useEffect(() => {
    main.current?.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    let live = true;
    let timer = 0;
    const load = () => {
      api<Overview>("/api/overview")
        .then((next) => {
          if (live) setOverview(next);
        })
        .catch(() => undefined);
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(load, 400);
    };
    load();
    window.addEventListener(DATA_CHANGED, later);
    return () => {
      live = false;
      window.clearTimeout(timer);
      window.removeEventListener(DATA_CHANGED, later);
    };
  }, [refresh]);

  const counts: Record<string, number> = {
    "/books/reminders": reminders?.count ?? 0,
    "/books/documents": reminders?.documents.length ?? 0,
    "/books/bills": reminders?.alerts.filter((alert) => alert.kind === "bill").length ?? 0,
    "/books/review": reminders?.alerts.find((alert) => alert.kind === "review") ? 1 : 0,
  };

  const kpis: { label: string; cents: number; to: string; tone?: string }[] = overview
    ? [
        { label: "Bank + cash", cents: overview.bankCents + overview.cashCents, to: "/books/cash", tone: overview.bankCents + overview.cashCents < 0 ? "out" : undefined },
        { label: "Invested", cents: overview.investedCents, to: "/books/investments" },
        { label: "Owed to me", cents: overview.owedCents, to: "/books/receivables" },
        { label: "I owe", cents: overview.dueCents, to: "/books/payables", tone: "out" },
      ]
    : [];

  return (
    <div className="desk">
      <section className="desk-kpis print-hide" aria-label="Household totals">
        {kpis.map((kpi) => (
          <Link key={kpi.label} to={kpi.to}>
            <span>{kpi.label}</span>
            <b className={kpi.tone}>{money(kpi.cents)}</b>
          </Link>
        ))}
      </section>
      <div className="desk-body">
        <nav className="desk-nav print-hide" aria-label="Books">
          {GROUPS.map((group) => (
            <div key={group.title || "home"} className="desk-nav-group">
              {group.title ? <span>{group.title}</span> : null}
              {group.items.map((item) => {
                const count = counts[item.to] ?? 0;
                const forced = item.to === "/books/reports" && pathname === "/books/statement";
                return (
                  <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive || forced ? "active" : undefined)}>
                    <Icon name={item.icon} />
                    <span>{item.label}</span>
                    {count > 0 ? <b aria-label={`${count} need attention`}>{count}</b> : null}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
        <main className="app-main desk-main" key={refresh} ref={main}>
          <DockContext.Provider value={dock}>{children}</DockContext.Provider>
        </main>
        <aside className="desk-dock print-hide" aria-label="Details" ref={setDock} />
      </div>
    </div>
  );
}
