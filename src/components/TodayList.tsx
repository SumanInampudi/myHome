import { Link } from "react-router-dom";
import { dueText } from "../accounts";
import { formatDateShort, money } from "../format";
import { ALERT_ICONS, useReminders } from "../reminders";
import type { Account } from "../accounts";
import { Icon } from "./ui";
import type { IconName } from "./ui/Icon";

type Row = { key: string; to: string; icon: IconName; title: string; meta: string; value?: string; late?: boolean };

export function TodayList({ cards, cardReminderDays }: { cards: Account[]; cardReminderDays: number }) {
  const reminders = useReminders().data;
  const rows: Row[] = [];

  for (const bill of reminders?.alerts.filter((alert) => alert.kind === "bill").slice(0, 3) ?? []) {
    rows.push({
      key: bill.key,
      to: bill.to,
      icon: "calendar",
      title: bill.title,
      meta: bill.status,
      value: bill.amountCents != null ? money(bill.amountCents) : undefined,
      late: bill.late,
    });
  }

  for (const card of cards
    .filter((item) => item.card?.cycle && item.card.cycle.dueCents > 0 && item.card.cycle.daysLeft <= cardReminderDays)
    .sort((a, b) => a.card!.cycle!.daysLeft - b.card!.cycle!.daysLeft)
    .slice(0, 3)) {
    rows.push({
      key: `card-${card.id}`,
      to: `/books/cash?account=${encodeURIComponent(card.id)}`,
      icon: "card",
      title: card.name,
      meta: dueText(card.card!.cycle!.daysLeft),
      value: money(card.card!.cycle!.dueCents),
      late: card.card!.cycle!.daysLeft <= 1,
    });
  }

  for (const doc of reminders?.documents.slice(0, 3) ?? []) {
    rows.push({
      key: `doc-${doc.id}`,
      to: `/books/documents?focus=${doc.id}`,
      icon: "document",
      title: doc.title,
      meta: doc.daysLeft < 0 ? "Expired" : `Expires ${formatDateShort(doc.expiresOn)}`,
      late: doc.daysLeft < 0,
    });
  }

  for (const alert of reminders?.alerts ?? []) {
    if (alert.kind === "bill" || alert.kind === "document" || alert.kind === "card") continue;
    rows.push({
      key: alert.key,
      to: alert.to,
      icon: ALERT_ICONS[alert.kind],
      title: alert.title,
      meta: alert.status,
      value: alert.amountCents != null ? money(alert.amountCents) : undefined,
      late: alert.late,
    });
  }

  if (!rows.length) return null;
  return (
    <section className="home-today" aria-label="Today">
      <h2>Today</h2>
      <ul>
        {rows.slice(0, 6).map((row) => (
          <li key={row.key}>
            <Link to={row.to}>
              <Icon name={row.icon} />
              <span>
                <b>{row.title}</b>
                <small className={row.late ? "out" : undefined}>{row.meta}</small>
              </span>
              {row.value ? <strong>{row.value}</strong> : <Icon name="next" />}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
