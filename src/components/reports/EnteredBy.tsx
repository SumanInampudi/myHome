import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { entryHref } from "../../entryLinks";
import { formatDateLong, money } from "../../format";
import type { Expense } from "../../types";
import { PersonPhoto } from "../Avatar";
import { BottomSheet, Icon } from "../ui";

type PersonSpend = { name: string; lines: Expense[]; totalCents: number };

function peopleOf(lines: Expense[]): PersonSpend[] {
  const groups = new Map<string, Expense[]>();
  for (const line of lines) {
    const name = line.enteredByName.trim() || "Someone";
    groups.set(name, [...(groups.get(name) ?? []), line]);
  }
  return [...groups.entries()]
    .map(([name, list]) => ({
      name,
      lines: [...list].sort((a, b) => b.spentOn.localeCompare(a.spentOn) || b.amountCents - a.amountCents),
      totalCents: list.reduce((sum, item) => sum + item.amountCents, 0),
    }))
    .sort((a, b) => b.totalCents - a.totalCents || a.name.localeCompare(b.name));
}

function byDate(lines: Expense[]): { day: string; lines: Expense[]; totalCents: number }[] {
  const groups = new Map<string, Expense[]>();
  for (const line of [...lines].sort((a, b) => b.spentOn.localeCompare(a.spentOn))) {
    groups.set(line.spentOn, [...(groups.get(line.spentOn) ?? []), line]);
  }
  return [...groups.entries()].map(([day, list]) => ({ day, lines: list, totalCents: list.reduce((sum, item) => sum + item.amountCents, 0) }));
}

function PersonDialog({ person, onClose }: { person: PersonSpend; onClose: () => void }) {
  const days = byDate(person.lines);
  return (
    <BottomSheet open title={person.name} onClose={onClose} autoFocus={false}>
      <div className="rp-person-detail">
        <div className="rp-person-hero">
          <PersonPhoto name={person.name} fallback={<Icon name="person" />} />
          <div>
            <strong className="out">{money(person.totalCents)}</strong>
            <small>
              {person.lines.length} {person.lines.length === 1 ? "expense" : "expenses"} · {days.length} {days.length === 1 ? "day" : "days"}
            </small>
          </div>
        </div>
        {days.map((group) => (
          <section key={group.day} className="rp-person-day">
            <header>
              <span>{formatDateLong(group.day)}</span>
              <b className="out">{money(group.totalCents)}</b>
            </header>
            <ul className="rp-list">
              {group.lines.map((line) => (
                <li key={line.id}>
                  <Link to={entryHref("expense", line.id)} onClick={onClose}>
                    <span>
                      <b>{line.categoryName}</b>
                      <small>{[line.paymentMethodName, line.note.trim()].filter(Boolean).join(" · ") || "Expense"}</small>
                    </span>
                    <strong className="out">{money(line.amountCents)}</strong>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </BottomSheet>
  );
}

export function EnteredBy({ lines }: { lines: Expense[] }) {
  const people = useMemo(() => peopleOf(lines), [lines]);
  const [picked, setPicked] = useState<string | null>(null);
  const person = people.find((item) => item.name === picked) ?? null;
  const total = people.reduce((sum, item) => sum + item.totalCents, 0);

  if (!people.length) return null;
  return (
    <>
      <section className="story-panel">
        <h2>Entered by</h2>
        <p className="story-lede">Tap a person to see their expenses by date.</p>
        <div className="rp-people">
          {people.map((item) => {
            const share = total ? item.totalCents / total : 0;
            return (
              <button key={item.name} type="button" className="rp-person" aria-pressed={picked === item.name} onClick={() => setPicked(item.name)}>
                <PersonPhoto name={item.name} fallback={<Icon name="person" />} />
                <span>
                  <b>{item.name}</b>
                  <small>
                    {item.lines.length} {item.lines.length === 1 ? "expense" : "expenses"} · {Math.round(share * 100)}%
                  </small>
                  <i className="rp-person-track" aria-hidden="true">
                    <i style={{ width: `${Math.max(share > 0 ? 6 : 0, share * 100)}%` }} />
                  </i>
                </span>
                <strong className="out">{money(item.totalCents)}</strong>
              </button>
            );
          })}
        </div>
      </section>
      {person ? <PersonDialog person={person} onClose={() => setPicked(null)} /> : null}
    </>
  );
}
