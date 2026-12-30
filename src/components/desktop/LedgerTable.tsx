import { useEffect, useMemo, useState, type ReactNode } from "react";
import { addMonths, formatDateShort, formatMonthLong, money, todayISO } from "../../format";
import { isViewOnly } from "../../viewOnly";
import { Tag } from "../RowList";
import { Icon } from "../ui/Icon";

export type LedgerRow = {
  id: string;
  day: string;
  createdAt: string;
  name: string;
  note: string;
  extra?: string;
  by: string;
  amountCents: number;
  receipts?: number;
  locked: boolean;
  needsReview: boolean;
};

type SortKey = "day" | "name" | "extra" | "by" | "amountCents";
type Status = "all" | "review" | "open" | "locked" | "missing";

export function LedgerTable({
  rows,
  nameLabel,
  allLabel,
  extraLabel,
  tone,
  withReceipts = false,
  selectedId,
  flashId,
  onOpen,
  onReceipt,
  nameCell,
  pick,
  tools,
  allTime = false,
  only,
  day,
  onClearDay,
}: {
  rows: LedgerRow[];
  nameLabel: string;
  allLabel: string;
  extraLabel?: string;
  tone: "in" | "out";
  withReceipts?: boolean;
  selectedId: string | null;
  flashId?: string | null;
  onOpen: (id: string) => void;
  onReceipt?: (id: string) => void;
  nameCell?: (row: LedgerRow) => ReactNode;
  pick?: { picked: Set<string>; can: (id: string) => boolean; all: (ids: string[]) => void };
  tools?: ReactNode;
  allTime?: boolean;
  only?: { name: string; tick: number } | null;
  day?: string | null;
  onClearDay?: () => void;
}) {
  const thisMonth = todayISO().slice(0, 7);
  const [month, setMonth] = useState(allTime ? "" : thisMonth);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: "day", down: true });

  useEffect(() => {
    if (!flashId) return;
    const target = rows.find((row) => row.id === flashId);
    if (!target) return;
    setMonth((current) => (current && current !== target.day.slice(0, 7) ? target.day.slice(0, 7) : current));
    setText("");
    setName("");
    setStatus("all");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a row is pointed at
  }, [flashId]);

  useEffect(() => {
    if (!only) return;
    setName(only.name);
    setMonth("");
    setText("");
    setStatus("all");
  }, [only]);

  useEffect(() => {
    if (day) setMonth(day.slice(0, 7));
  }, [day]);

  function moveMonth(next: string) {
    if (day) onClearDay?.();
    setMonth(next);
  }

  const names = useMemo(() => [...new Set(rows.map((row) => row.name))].sort((a, b) => a.localeCompare(b)), [rows]);

  const shown = useMemo(() => {
    const needle = text.trim().toLowerCase();
    const list = rows.filter((row) => {
      if (day ? row.day !== day : month && !row.day.startsWith(month)) return false;
      if (name && row.name !== name) return false;
      if (status === "review" && !row.needsReview) return false;
      if (status === "open" && row.locked) return false;
      if (status === "locked" && !row.locked) return false;
      if (status === "missing" && row.receipts) return false;
      if (!needle) return true;
      return [row.name, row.note, row.extra ?? "", row.by, String(row.amountCents / 100), formatDateShort(row.day)].join(" ").toLowerCase().includes(needle);
    });
    const { key, down } = sort;
    return list.sort((a, b) => {
      const left = a[key] ?? "";
      const right = b[key] ?? "";
      const order = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right));
      const tie = b.day.localeCompare(a.day) || b.createdAt.localeCompare(a.createdAt);
      return (down ? -order : order) || tie;
    });
  }, [rows, day, month, name, status, text, sort]);

  const total = shown.reduce((sum, row) => sum + row.amountCents, 0);
  const filtered = Boolean(text || name || status !== "all");

  function head(key: SortKey, label: string, className?: string) {
    const on = sort.key === key;
    return (
      <th className={className} aria-sort={on ? (sort.down ? "descending" : "ascending") : "none"}>
        <button type="button" onClick={() => setSort({ key, down: on ? !sort.down : key === "day" || key === "amountCents" })}>
          {label}
          {on ? <span aria-hidden="true">{sort.down ? " ↓" : " ↑"}</span> : null}
        </button>
      </th>
    );
  }

  return (
    <section className="ledger-table">
      <div className="ledger-tools">
        <div className="ledger-month">
          <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => moveMonth(addMonths(month || thisMonth, -1))}>
            <Icon name="prev" />
          </button>
          <b>{month ? formatMonthLong(month) : "All time"}</b>
          <button type="button" className="icon-btn" aria-label="Next month" onClick={() => moveMonth(addMonths(month || thisMonth, 1))}>
            <Icon name="next" />
          </button>
          <button type="button" className="ledger-chip" onClick={() => moveMonth(month ? "" : thisMonth)}>
            {month ? "All time" : "This month"}
          </button>
          {day ? (
            <button type="button" className="ledger-chip" aria-pressed="true" title="Show the whole month" onClick={onClearDay}>
              {formatDateShort(day)} ×
            </button>
          ) : null}
        </div>
        <input type="search" aria-label="Filter entries" placeholder="Filter" value={text} onChange={(event) => setText(event.target.value)} />
        <select aria-label={nameLabel} value={name} onChange={(event) => setName(event.target.value)}>
          <option value="">{allLabel}</option>
          {names.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <select aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value as Status)}>
          <option value="all">Any status</option>
          <option value="review">Needs review</option>
          <option value="open">Not locked</option>
          <option value="locked">Locked</option>
          {withReceipts && !isViewOnly() ? <option value="missing">Missing receipt</option> : null}
        </select>
        {filtered ? (
          <button
            type="button"
            className="ledger-chip"
            onClick={() => {
              setText("");
              setName("");
              setStatus("all");
            }}
          >
            Clear
          </button>
        ) : null}
        {tools ? <div className="ledger-extra">{tools}</div> : null}
      </div>
      <p className="ledger-sum">
        <span>{shown.length} {shown.length === 1 ? "entry" : "entries"}</span>
        <b className={tone}>{money(total)}</b>
      </p>
      <div className="ledger-frame">
        <table>
          <thead>
            <tr>
              {pick ? (
                <th className="ledger-pick">
                  <input
                    type="checkbox"
                    aria-label="Select all shown"
                    checked={shown.some((row) => pick.can(row.id)) && shown.filter((row) => pick.can(row.id)).every((row) => pick.picked.has(row.id))}
                    onChange={() => pick.all(shown.map((row) => row.id))}
                  />
                </th>
              ) : null}
              {head("day", "Date")}
              {head("name", nameLabel)}
              <th>Note</th>
              {extraLabel ? head("extra", extraLabel, "ledger-pay") : null}
              {head("by", "Entered by", "ledger-by")}
              <th>Status</th>
              {head("amountCents", "Amount", "num")}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr
                key={row.id}
                id={`entry-${row.id}`}
                tabIndex={0}
                className={[selectedId === row.id ? "on" : "", flashId === row.id ? "focus-flash" : ""].filter(Boolean).join(" ") || undefined}
                aria-selected={selectedId === row.id}
                onClick={() => onOpen(row.id)}
                onKeyDown={(event) => {
                  if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                    event.preventDefault();
                    onOpen(row.id);
                  }
                }}
              >
                {pick ? (
                  <td className="ledger-pick">
                    {row.locked ? null : <input type="checkbox" aria-label={`Select ${row.name} ${money(row.amountCents)}`} checked={pick.picked.has(row.id)} disabled={!pick.can(row.id)} readOnly tabIndex={-1} />}
                  </td>
                ) : null}
                <td className="ledger-day">{formatDateShort(row.day)}</td>
                <td className="ledger-name">{nameCell ? nameCell(row) : row.name}</td>
                <td className="ledger-note" title={row.note || undefined}>
                  {row.note || "—"}
                </td>
                {extraLabel ? <td className="ledger-day ledger-pay">{row.extra || "—"}</td> : null}
                <td className="ledger-by">{row.by}</td>
                <td className="ledger-status">
                  {isViewOnly() ? null : row.receipts && onReceipt ? (
                    <button
                      type="button"
                      className="deposit-mark ledger-clip"
                      title="View receipt"
                      aria-label="View receipt"
                      onClick={(event) => {
                        event.stopPropagation();
                        onReceipt(row.id);
                      }}
                    >
                      <Icon name="paperclip" />
                      {row.receipts > 1 ? row.receipts : null}
                    </button>
                  ) : row.receipts ? (
                    <span className="deposit-mark" title="Receipt attached">
                      <Icon name="paperclip" />
                      {row.receipts > 1 ? row.receipts : null}
                    </span>
                  ) : null}
                  {row.needsReview ? <Tag tone="warn" icon="flag">Review</Tag> : row.locked ? <span className="deposit-mark" title="Locked"><Icon name="lock" /></span> : <Tag tone="info" icon="unlock">Open</Tag>}
                </td>
                <td className={`num ${tone}`}>{money(row.amountCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 ? <p className="empty ledger-empty">{filtered ? "No entries match these filters." : day ? "Nothing on this date." : month ? `Nothing in ${formatMonthLong(month)}.` : "No entries yet."}</p> : null}
      </div>
    </section>
  );
}
