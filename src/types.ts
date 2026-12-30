export type User = {
  id: string;
  name: string;
  email: string;
  avatar?: string | null;
  settings?: unknown;
};

export type NamedOption = {
  id: string;
  name: string;
  entryCount: number;
  budgetCents?: number | null;
  monthCents?: number;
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

export type Receipt = { id: string; name: string; type: string; size: number | null };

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
  receipts: Receipt[];
  paymentMethodId: string | null;
  paymentMethodName: string;
  accountId: string;
  accountName: string;
  locked: boolean;
  log: LedgerLog[];
  spreadMonths?: number;
  spreadFrom?: string | null;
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
  receipts: Receipt[];
  needsReview: boolean;
  locked: boolean;
  log: LedgerLog[];
};

export type Revenue = {
  id: string;
  amountCents: number;
  receivedOn: string;
  note: string;
  componentId: string;
  componentName: string;
  paymentMethodId: string | null;
  paymentMethodName: string;
  accountId: string;
  accountName: string;
  enteredByName: string;
  createdAt: string;
  needsReview: boolean;
  locked: boolean;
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
  today: string;
  billsDue: Bill[];
  capitalOwed: { callId: string; title: string; dueOn: string; partnerName: string; amountCents: number }[];
  settle: { transfers: Transfer[]; paidOutCents: number; stillInStationCents: number };
  digest: { weekStart: string; weekEnd: string; totals: DigestTotals; people: DigestPerson[] };
};

export type Transfer = { from: string; to: string; amountCents: number };

export type BillStatus = "paid" | "overdue" | "due-week" | "upcoming" | "paused";

export type Bill = {
  id: string;
  name: string;
  categoryId: string;
  categoryName: string;
  amountCents: number;
  dueDay: number;
  vendor: string | null;
  active: boolean;
  month: string;
  dueOn: string;
  status: BillStatus;
  payment: { expenseId: string; paidOn: string; paidByName: string; amountCents: number } | null;
};

export type DigestTotals = {
  expensesCents: number;
  expenseCount: number;
  revenueCents: number;
  revenueCount: number;
  investedCents: number;
  investmentCount: number;
  flagged: number;
  cleared: number;
  changes: number;
};

export type DigestPerson = {
  name: string;
  added: number;
  edited: number;
  notes: number;
  flagged: number;
  cleared: number;
  receipts: number;
  addedCents: number;
};

export type ChargingStats = {
  sessions: number;
  energyWh: number;
  minutes: number;
  amountCents: number;
  perKwhCents: number | null;
  weekdays: { weekday: number; sessions: number; energyWh: number; amountCents: number; days: number }[];
  chargers: { charger: string; sessions: number; energyWh: number; amountCents: number }[];
};
