export type EntryKind = "expense" | "investment" | "revenue";

const pages: Record<EntryKind, string> = {
  expense: "/books/expenses",
  investment: "/books/investments",
  revenue: "/books/revenue",
};

export const kindLabel: Record<EntryKind, string> = {
  expense: "Expense",
  investment: "Investment",
  revenue: "Revenue",
};

export function entryHref(kind: EntryKind, id: string, opts?: { from?: "today"; day?: string }): string {
  const q = new URLSearchParams({ focus: id });
  if (opts?.from) q.set("from", opts.from);
  if (opts?.day) q.set("day", opts.day);
  return `${pages[kind]}?${q}`;
}

export function apiBook(kind: EntryKind): "expenses" | "investments" | "revenues" {
  return kind === "expense" ? "expenses" : kind === "investment" ? "investments" : "revenues";
}
