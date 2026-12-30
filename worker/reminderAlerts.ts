export type AlertKind = "reminder" | "bill" | "document" | "review" | "unlocked" | "card";

export type Alert = {
  key: string;
  seenKeys: string[];
  kind: AlertKind;
  title: string;
  status: string;
  late: boolean;
  to: string;
  dueOn?: string;
  amountCents?: number;
  detail?: string;
  since?: string;
  reminderId?: string;
};

type Source = {
  reminders: { id: string; title: string; dueOn: string; daysLeft: number; active: boolean; mine: boolean }[];
  bills: { id: string; name: string; month: string; dueOn: string; daysLeft: number; amountCents: number }[];
  documents: { id: string; title: string; expiresOn: string; daysLeft: number }[];
  cards: { id: string; name: string; daysLeft: number; dueCents: number; dueOn: string }[];
  reviews: number;
  reviewIds: string[];
  unlocked: { kind: "expense" | "revenue" | "investment"; count: number; firstDay: string; firstId: string; ids: string[] }[];
};

export function dueText(daysLeft: number): string {
  if (daysLeft < 0) return daysLeft === -1 ? "1 day overdue" : `${-daysLeft} days overdue`;
  if (daysLeft === 0) return "Due today";
  if (daysLeft === 1) return "Due tomorrow";
  return `Due in ${daysLeft} days`;
}

function expiryText(daysLeft: number): string {
  if (daysLeft < 0) return daysLeft === -1 ? "Expired yesterday" : `Expired ${-daysLeft} days ago`;
  if (daysLeft === 0) return "Expires today";
  if (daysLeft === 1) return "Expires tomorrow";
  return `Expires in ${daysLeft} days`;
}

function stage(daysLeft: number): string {
  return daysLeft < 0 ? "late" : daysLeft === 0 ? "today" : "soon";
}

const LEDGER_PAGES = { expense: "/books/expenses", revenue: "/books/revenue", investment: "/books/investments" };

export function buildAlerts(source: Source): Alert[] {
  const dated: Alert[] = [
    ...source.reminders
      .filter((item) => item.active && item.mine)
      .map((item) => ({
        key: `reminder-${item.id}`,
        seenKeys: [`reminder-${item.id}-${item.dueOn}-${stage(item.daysLeft)}`],
        kind: "reminder" as const,
        title: item.title,
        status: dueText(item.daysLeft),
        late: item.daysLeft < 0,
        to: `/books/reminders?focus=${encodeURIComponent(item.id)}`,
        dueOn: item.dueOn,
        reminderId: item.id,
      })),
    ...source.bills.map((bill) => ({
      key: `bill-${bill.id}-${bill.month}`,
      seenKeys: [`bill-${bill.id}-${bill.dueOn}-${stage(bill.daysLeft)}`],
      kind: "bill" as const,
      title: bill.name,
      status: dueText(bill.daysLeft),
      late: bill.daysLeft < 0,
      to: `/books/bills?month=${bill.month}&focus=${encodeURIComponent(bill.id)}`,
      dueOn: bill.dueOn,
      amountCents: bill.amountCents,
    })),
    ...source.cards.map((card) => ({
      key: `card-${card.id}`,
      seenKeys: [`card-${card.id}-${card.dueOn}-${stage(card.daysLeft)}`],
      kind: "card" as const,
      title: card.name,
      status: dueText(card.daysLeft),
      late: card.daysLeft < 0,
      to: `/books/cash?account=${encodeURIComponent(card.id)}`,
      dueOn: card.dueOn,
      amountCents: card.dueCents,
    })),
    ...source.documents.map((doc) => ({
      key: `doc-${doc.id}`,
      seenKeys: [`doc-${doc.id}-${doc.expiresOn}-${stage(doc.daysLeft)}`],
      kind: "document" as const,
      title: doc.title,
      status: expiryText(doc.daysLeft),
      late: doc.daysLeft < 0,
      to: `/books/documents?focus=${encodeURIComponent(doc.id)}`,
      dueOn: doc.expiresOn,
    })),
  ].sort((a, b) => (a.dueOn ?? "").localeCompare(b.dueOn ?? ""));

  if (source.reviews > 0) {
    dated.push({
      key: "review",
      seenKeys: source.reviewIds.map((id) => `review-${id}`),
      kind: "review",
      title: source.reviews === 1 ? "1 flagged transaction" : `${source.reviews} flagged transactions`,
      status: "Review",
      late: false,
      to: "/books/review",
      detail: "Waiting for review",
    });
  }
  for (const group of source.unlocked) {
    const noun = group.count === 1 ? group.kind : `${group.kind}s`;
    dated.push({
      key: `unlocked-${group.kind}`,
      seenKeys: group.ids.map((id) => `unlocked-${id}`),
      kind: "unlocked",
      title: `${group.count} unlocked ${noun}`,
      status: "Lock",
      late: false,
      to: group.kind === "expense" ? `/books/expenses?on=${group.firstDay}` : `${LEDGER_PAGES[group.kind]}?focus=${encodeURIComponent(group.firstId)}&day=${group.firstDay}`,
      since: group.firstDay,
    });
  }
  return dated;
}

export function isUnread(alert: Alert, seen: Set<string>): boolean {
  return alert.seenKeys.some((key) => !seen.has(key));
}
