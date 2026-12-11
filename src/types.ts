export type User = {
  id: string;
  name: string;
  email: string;
};

export type NamedOption = {
  id: string;
  name: string;
  entryCount: number;
};

export type Partner = {
  id: string;
  name: string;
};

export type LedgerLog = {
  action: "created" | "updated";
  actorName: string;
  detail: string;
  at: string;
};

export type Expense = {
  id: string;
  amountCents: number;
  spentOn: string;
  note: string;
  categoryId: string;
  categoryName: string;
  enteredByName: string;
  createdAt: string;
  needsReview: boolean;
  receiptName: string | null;
  receiptType: string | null;
  receiptSize: number | null;
  log: LedgerLog[];
};

export type Investment = {
  id: string;
  amountCents: number;
  investedOn: string;
  note: string;
  investorName: string;
  investorUserId: string | null;
  enteredByName: string;
  createdAt: string;
  receiptName: string | null;
  receiptType: string | null;
  receiptSize: number | null;
  needsReview: boolean;
  log: LedgerLog[];
};

export type Revenue = {
  id: string;
  amountCents: number;
  receivedOn: string;
  note: string;
  componentId: string;
  componentName: string;
  enteredByName: string;
  createdAt: string;
  needsReview: boolean;
  log: LedgerLog[];
};

export type AttentionItem = {
  kind: "expense" | "investment" | "revenue";
  reason: "review" | "receipt";
  id: string;
  amountCents: number;
  date: string;
  label: string;
  note: string;
};

export type PartnerPosition = {
  name: string;
  investedCents: number;
  shareCents: number | null;
};

export type Summary = {
  investedCents: number;
  expensesCents: number;
  revenueCents: number;
  positionCents: number;
  partnerCount: number;
  partnerLimit: number;
  expenseCount: number;
  investmentCount: number;
  revenueCount: number;
  byCategory: { name: string; totalCents: number }[];
  byInvestor: { name: string; totalCents: number }[];
  byComponent: { name: string; totalCents: number }[];
  partnerPositions: PartnerPosition[];
  attention: AttentionItem[];
  thisMonth: {
    investedCents: number;
    revenueCents: number;
    expensesCents: number;
    surplusCents: number;
  };
};
