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

export function entryHref(kind: EntryKind, id: string): string {
  return `${pages[kind]}?focus=${encodeURIComponent(id)}`;
}

export function apiBook(kind: EntryKind): "expenses" | "investments" | "revenues" {
  return kind === "expense" ? "expenses" : kind === "investment" ? "investments" : "revenues";
}
