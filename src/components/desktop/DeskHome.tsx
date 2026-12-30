import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { banksOf, cardsOf, dueText, type Account } from "../../accounts";
import { api } from "../../api";
import { entryHref, kindLabel, type EntryKind } from "../../entryLinks";
import { formatDateLong, formatDateShort, formatMonthLong, maskAmounts, money, todayISO } from "../../format";
import { ALERT_ICONS, useReminders } from "../../reminders";
import type { Bill, Expense, LedgerLog, Receipt, Revenue } from "../../types";
import { useLoad } from "../../useLoad";
import { PersonName } from "../Avatar";
import { ReceiptGallery } from "../ledger/ReceiptSet";
import { Action, Actions, EntryLog, Facts, Note, Tag } from "../RowList";
import { SinceOpened } from "../SinceOpened";
import { PageHelp } from "../help/PageHelp";
import { PageHeader } from "../ui/PageHeader";
import { Icon } from "../ui/Icon";
import type { IconName } from "../ui/Icon";
import { DockPanel } from "./dock";

type Overview = {
  cashCents: number;
  bankCents: number;
  expensesCents: number;
  accounts: Account[];
  owedCents: number;
  dueCents: number;
  investedCents: number;
};

type Entry = {
  kind: EntryKind;
  id: string;
  day: string;
  createdAt: string;
  name: string;
  note: string;
  by: string;
  amountCents: number;
  payment?: string;
  receipts?: Receipt[];
  locked: boolean;
  needsReview: boolean;
  log: LedgerLog[];
};

function Card({ title, to, link, children }: { title: string; to?: string; link?: string; children: ReactNode }) {
  return (
    <section className="desk-card">
      <header>
        <h2>{title}</h2>
        {to ? <Link to={to}>{link ?? "See all"}</Link> : null}
      </header>
      {children}
    </section>
  );
}

function Line({ to, icon, title, meta, value, tone }: { to: string; icon?: IconName; title: ReactNode; meta?: ReactNode; value?: ReactNode; tone?: string }) {
  return (
    <li>
      <Link to={to} className="desk-line">
        {icon ? <Icon name={icon} /> : null}
        <span>
          <b>{title}</b>
          {meta ? <small>{meta}</small> : null}
        </span>
        {value ? <strong className={tone}>{value}</strong> : null}
      </Link>
    </li>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="desk-empty">{children}</p>;
}

export function DeskHome({ data }: { data: Overview }) {
  const month = todayISO().slice(0, 7);
  const reminders = useReminders().data;
  const expenses = useLoad(() => api<{ entries: Expense[] }>("/api/expenses"));
  const revenues = useLoad(() => api<{ entries: Revenue[] }>("/api/revenues"));
  const bills = useLoad(() => api<{ bills: Bill[] }>(`/api/bills?month=${month}`), month);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [history, setHistory] = useState(false);

  const entries = useMemo<Entry[]>(() => {
    const base = (kind: EntryKind, entry: Expense | Revenue, day: string, name: string): Entry => ({
      kind,
      id: entry.id,
      day,
      createdAt: entry.createdAt,
      name,
      note: entry.note,
      by: entry.enteredByName,
      amountCents: entry.amountCents,
      locked: entry.locked,
      needsReview: entry.needsReview,
      log: entry.log,
    });
    return [
      ...(expenses.data?.entries ?? []).map((entry) => ({ ...base("expense", entry, entry.spentOn, entry.categoryName), payment: entry.paymentMethodName, receipts: entry.receipts })),
      ...(revenues.data?.entries ?? []).map((entry) => base("revenue", entry, entry.receivedOn, entry.componentName)),
    ].sort((a, b) => b.day.localeCompare(a.day) || b.createdAt.localeCompare(a.createdAt));
  }, [expenses.data, revenues.data]);

  const keyOf = (entry: Entry) => `${entry.kind}-${entry.id}`;
  const open = entries.find((entry) => keyOf(entry) === openKey);
  const recent = entries.slice(0, 12);
  const reviews = entries.filter((entry) => entry.needsReview);
  const alerts = (reminders?.alerts ?? []).filter((alert) => alert.kind !== "bill" && alert.kind !== "review");
  const due = (bills.data?.bills ?? []).filter((bill) => bill.active && bill.status !== "paid" && bill.status !== "paused").sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const cards = cardsOf(data.accounts ?? []);
  const monthExpenses = (expenses.data?.entries ?? []).filter((entry) => entry.spentOn.startsWith(month)).reduce((sum, entry) => sum + entry.amountCents, 0);
  const monthIncome = (revenues.data?.entries ?? []).filter((entry) => entry.receivedOn.startsWith(month)).reduce((sum, entry) => sum + entry.amountCents, 0);
  const attentionCount = reviews.length + alerts.length;

  return (
    <div className="page desk-home">
      <PageHeader title="Home" lede={`What needs attention and how ${formatMonthLong(month)} is going.`} action={<PageHelp />} />
      <SinceOpened />
      <div className="desk-grid">
        <Card title="Needs attention" to="/books/review" link="Review queue">
          {attentionCount === 0 ? <Empty>Nothing needs attention right now.</Empty> : null}
          <ul>
            {reviews.slice(0, 5).map((item) => (
              <Line
                key={`${item.kind}-${item.id}`}
                to={entryHref(item.kind, item.id)}
                icon="flag"
                title={item.name}
                meta={`${kindLabel[item.kind]} · ${formatDateShort(item.day)}`}
                value={money(item.amountCents)}
              />
            ))}
            {alerts.slice(0, 5).map((alert) => (
              <Line
                key={alert.key}
                to={alert.to}
                icon={ALERT_ICONS[alert.kind]}
                title={maskAmounts(alert.title)}
                meta={<span className={alert.late ? "out" : undefined}>{maskAmounts(alert.status)}</span>}
                value={alert.amountCents != null ? money(alert.amountCents) : undefined}
              />
            ))}
          </ul>
        </Card>

        <Card title="Banks and cash" to="/books/cash" link="Cash & bank">
          <ul>
            {banksOf(data.accounts ?? []).map((bank) => (
              <Line key={bank.id} to={`/books/cash?account=${encodeURIComponent(bank.id)}`} title={bank.name} value={money(bank.balanceCents)} />
            ))}
            <Line to="/books/cash?account=cash" title="Cash" value={money(data.cashCents)} />
          </ul>
        </Card>

        <Card title={formatMonthLong(month)} to="/books/reports" link="Reports">
          <dl className="desk-facts">
            <div><dt>Income</dt><dd className="in">{money(monthIncome)}</dd></div>
            <div><dt>Expenses</dt><dd className="out">{money(monthExpenses)}</dd></div>
            <div><dt>Kept</dt><dd className={monthIncome - monthExpenses < 0 ? "out" : "in"}>{money(monthIncome - monthExpenses)}</dd></div>
            <div><dt>Invested</dt><dd>{money(data.investedCents)}</dd></div>
          </dl>
        </Card>

        <Card title="Upcoming bills" to="/books/bills" link="All bills">
          {due.length === 0 && cards.every((card) => !card.card?.cycle || card.card.cycle.dueCents <= 0) ? <Empty>{bills.loading ? "Loading…" : "No unpaid bills this month."}</Empty> : null}
          <ul>
            {due.slice(0, 6).map((bill) => (
              <Line
                key={`${bill.id}-${bill.month}`}
                to={`/books/bills?month=${bill.month}`}
                icon="calendar"
                title={bill.name}
                meta={<span className={bill.status === "overdue" ? "out" : undefined}>{bill.status === "overdue" ? "Overdue · " : "Due "}{formatDateShort(bill.dueOn)}</span>}
                value={money(bill.amountCents)}
              />
            ))}
            {cards.filter((card) => card.card?.cycle && card.card.cycle.dueCents > 0).map((card) => (
              <Line
                key={card.id}
                to={`/books/cash?account=${encodeURIComponent(card.id)}`}
                icon="card"
                title={card.name}
                meta={dueText(card.card!.cycle!.daysLeft)}
                value={money(card.card!.cycle!.dueCents)}
              />
            ))}
          </ul>
        </Card>
      </div>

      <Card title="Recent entries" to="/books/expenses" link="Expenses">
        {recent.length === 0 ? (
          <Empty>{expenses.loading || revenues.loading ? "Loading…" : "No entries yet."}</Empty>
        ) : (
          <div className="ledger-frame flat">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Name</th>
                  <th>Note</th>
                  <th className="ledger-by">Entered by</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((entry) => {
                  const key = keyOf(entry);
                  const pick = () => {
                    setOpenKey(key);
                    setHistory(false);
                  };
                  return (
                    <tr
                      key={key}
                      tabIndex={0}
                      className={openKey === key ? "on" : undefined}
                      aria-selected={openKey === key}
                      onClick={pick}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          pick();
                        }
                      }}
                    >
                      <td className="ledger-day">{formatDateShort(entry.day)}</td>
                      <td className="ledger-day">{kindLabel[entry.kind]}</td>
                      <td className="ledger-name">
                        {entry.name} {entry.needsReview ? <Tag tone="warn" icon="flag">Review</Tag> : null}
                      </td>
                      <td className="ledger-note">{entry.note || "—"}</td>
                      <td className="ledger-by">{entry.by}</td>
                      <td className={`num ${entry.kind === "expense" ? "out" : "in"}`}>{money(entry.amountCents)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <DockPanel title={open.name} onClose={() => setOpenKey(null)}>
          <div className="deposit-detail">
            <strong className={`dock-amount ${open.kind === "expense" ? "out" : "in"}`}>{money(open.amountCents)}</strong>
            <Note>{open.note}</Note>
            <Facts
              rows={[
                ["Type", kindLabel[open.kind]],
                ["Date", formatDateLong(open.day)],
                ["Payment", open.payment],
                ["Entered by", <PersonName name={open.by} />],
                ["Status", [open.locked ? "Locked" : "Not locked", open.needsReview ? "Needs review" : ""].filter(Boolean).join(" · ")],
              ]}
            />
            {open.kind === "expense" && open.receipts?.length ? (
              <ReceiptGallery compact book="expenses" entryId={open.id} receipts={open.receipts} title={`${open.name} · ${money(open.amountCents)}`} />
            ) : null}
            <Actions>
              <Link className="desk-action" to={entryHref(open.kind, open.id)}>
                <Icon name={open.locked ? "next" : "pencil"} /> {open.locked ? "Open entry" : "Edit or manage"}
              </Link>
              <Action icon="history" pressed={history} onClick={() => setHistory((value) => !value)}>History</Action>
            </Actions>
            {history ? <EntryLog log={open.log} /> : null}
          </div>
        </DockPanel>
      ) : null}
    </div>
  );
}
