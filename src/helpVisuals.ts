import type { IconName } from "./components/ui/Icon";
import { IDLE_MINUTES } from "./idle";
import { MAX_RECEIPTS } from "./receipts";

export type HelpTone = "in" | "out" | "bank" | "cash" | "plain";
export type HelpNode = { label: string; value?: string; note?: string; icon?: IconName; tone?: HelpTone };

export type HelpDiagram =
  | { kind: "flow"; title: string; example?: boolean; rows: HelpNode[][]; total?: HelpNode; split?: HelpNode[] }
  | { kind: "move"; title: string; example?: boolean; from: HelpNode; via: string; to: HelpNode; caption?: string; then?: HelpNode[] }
  | { kind: "months"; title: string; example?: boolean; payment: HelpNode; caption: string; share: string; months: string[] }
  | { kind: "shares"; title: string; example?: boolean; people: [string, string]; split: number; bars: { label: string; values: [string, string] }[] }
  | { kind: "tiles"; title: string; example?: boolean; tiles: HelpNode[] }
  | { kind: "decline"; title: string; example?: boolean; caption: string; points: { label: string; value: string; share: number }[] };

export type HelpStep = { icon: IconName; title: string; note: string; tone?: HelpTone };
export type HelpTip = { icon: IconName; text: string };
export type HelpVisual = { lead: string; diagram?: HelpDiagram; steps: HelpStep[]; tips: HelpTip[] };

const step = (icon: IconName, title: string, note: string, tone?: HelpTone): HelpStep => ({ icon, title, note, tone });
const tip = (icon: IconName, text: string): HelpTip => ({ icon, text });

export const HELP_VISUALS: Record<string, HelpVisual> = {
  money: {
    lead: "What you have, what is invested, and what you owe.",
    diagram: {
      kind: "flow",
      title: "Household money",
      example: true,
      rows: [
        [
          { label: "Bank", value: "₹1,20,000", icon: "bank", tone: "bank" },
          { label: "Cash", value: "₹8,000", icon: "cash", tone: "cash" },
        ],
        [
          { label: "Investments", value: "₹2,00,000", icon: "invest", tone: "in" },
          { label: "I owe", value: "₹15,000", icon: "owe", tone: "out" },
        ],
      ],
      total: { label: "Bank + cash", value: "₹1,28,000" },
    },
    steps: [
      step("wallet", "Set up accounts", "Banks, cash, and cards"),
      step("cash", "Record expenses", "When they are paid", "out"),
      step("bank", "Record income", "When money comes in"),
    ],
    tips: [
      tip("eye", "Use the eye button at the top to hide or show amounts."),
      tip("calendar", "Today lists bills, card dues, documents, reviews, and reminders."),
      tip("pulse", "Since you last opened shows what someone else changed since your previous visit on this device."),
    ],
  },
  expenses: {
    lead: "Record what the household spends, day by day.",
    diagram: {
      kind: "tiles",
      title: "Ways to add an expense",
      tiles: [
        { label: "One expense", note: "A single payment", icon: "plus", tone: "in" },
        { label: "Quick add", note: "Several for the same day", icon: "plus", tone: "in" },
        { label: "Spread over months", note: "A yearly premium", icon: "calendar", tone: "bank" },
      ],
    },
    steps: [
      step("calendar", "Pick the day", "The day it was paid"),
      step("cash", "Enter amount", "And how it was paid"),
      step("tag", "Choose a type", "Add a note or receipt, then save"),
    ],
    tips: [
      tip("lock", "Lock an expense once it's final. Locked expenses can't be changed."),
      tip("paperclip", `You can attach up to ${MAX_RECEIPTS} receipts to an expense.`),
      tip("paperclip", "If you save without a receipt, Add receipt on the saved message opens the file picker."),
      tip("help", "My Pocket warns you when an expense looks like one already saved."),
      tip("search", "Find looks across expenses by type, note, or amount."),
    ],
  },
  spread: {
    lead: "For one payment that covers several months, like a year's insurance.",
    diagram: {
      kind: "months",
      title: "One payment, counted across 12 months",
      example: true,
      payment: { label: "Leaves the bank in April", value: "−₹1,20,000", icon: "bank", tone: "out" },
      caption: "Reports counts ₹10,000 each month",
      share: "10K",
      months: ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"],
    },
    steps: [
      step("plus", "Add expense", "Full amount, on the day paid"),
      step("check", "Turn on spread", "Spread over months switch"),
      step("calendar", "Pick months", "How many, and the start"),
    ],
    tips: [
      tip("check", "No extra expenses are created."),
      tip("pdf", "Reports and Statement count the monthly share."),
      tip("cash", "The Expenses list still shows the full payment on the day it was paid."),
    ],
  },
  income: {
    lead: "Record money that comes into the household.",
    diagram: {
      kind: "flow",
      title: "Where income goes",
      rows: [[{ label: "Income received", icon: "bank", tone: "in" }]],
      split: [
        { label: "Bank", note: "Adds to the bank balance", icon: "bank", tone: "bank" },
        { label: "Cash", note: "Adds to cash on hand", icon: "cash", tone: "cash" },
      ],
    },
    steps: [
      step("plus", "Add income", "Enter the date and amount"),
      step("tag", "Pick a type", "What the money came from"),
      step("bank", "Received in", "Bank or cash"),
    ],
    tips: [tip("tag", "Income types can be added from Income types in the menu."), tip("search", "Find looks across income by type, note, or amount.")],
  },
  cash: {
    lead: "Keep bank balances, cash, and credit cards in one place.",
    diagram: {
      kind: "move",
      title: "How cash moves",
      from: { label: "Bank", icon: "bank", tone: "bank" },
      via: "Withdraw",
      to: { label: "Cash", icon: "cash", tone: "cash" },
      then: [
        { label: "Spend", note: "Pay a cash expense", icon: "cash", tone: "out" },
        { label: "Deposit", note: "Return to the bank", icon: "bank", tone: "bank" },
        { label: "Pay card", note: "Settle the card bill", icon: "card", tone: "out" },
      ],
    },
    steps: [
      step("plus", "Add a bank or card", "Keep balances current"),
      step("transfer", "Move money", "When it actually moves"),
      step("card", "Pay the card", "When you pay the bill"),
    ],
    tips: [tip("card", "Credit card spends do not leave the bank until you pay the card."), tip("bell", "Due dates appear on Overview and in reminders."), tip("search", "Find looks through the selected account.")],
  },
  investments: {
    lead: "Track mutual funds and other investments.",
    diagram: {
      kind: "move",
      title: "What a purchase does",
      from: { label: "Bank", icon: "bank", tone: "bank" },
      via: "Buy",
      to: { label: "Investments", icon: "invest", tone: "in" },
    },
    steps: [
      step("plus", "Add a fund", "Name it once"),
      step("invest", "Buy or sell", "Amount, date, and bank"),
      step("lock", "Lock", "When the details are final"),
    ],
    tips: [tip("check", "A purchase is not an expense. It moves money from the bank into the investment.")],
  },
  owed: {
    lead: "Track money other people still owe you.",
    diagram: {
      kind: "move",
      title: "Lending and getting it back",
      from: { label: "Owed to me", icon: "labour", tone: "in" },
      via: "Repaid",
      to: { label: "Bank or cash", icon: "bank", tone: "bank" },
    },
    steps: [
      step("plus", "Add", "Person, date, and amount"),
      step("cash", "Record repayment", "As money comes in"),
      step("lock", "Lock", "When the details are final"),
    ],
    tips: [tip("clock", "Interest, if any, is worked out from the rate you set."), tip("search", "Find looks through people, notes, and amounts.")],
  },
  owe: {
    lead: "Track money you still owe other people.",
    diagram: {
      kind: "move",
      title: "Borrowing and paying back",
      from: { label: "Bank or cash", icon: "bank", tone: "bank" },
      via: "Pay",
      to: { label: "I owe", icon: "owe", tone: "out" },
    },
    steps: [
      step("plus", "Add", "Person, date, and amount"),
      step("cash", "Record payment", "As you pay it"),
      step("lock", "Lock", "When the details are final"),
    ],
    tips: [tip("wallet", "Paying someone is recorded here and leaves the bank or cash you chose."), tip("search", "Find looks through people, notes, and amounts.")],
  },
  reports: {
    lead: "See how the household is doing over time.",
    diagram: {
      kind: "tiles",
      title: "Report views",
      tiles: [
        { label: "In & out", note: "Money in and out", icon: "chart", tone: "in" },
        { label: "Expenses", note: "Where money goes", icon: "cash", tone: "out" },
        { label: "Income", note: "What came in", icon: "bank", tone: "bank" },
        { label: "Today", note: "One day's books", icon: "calendar", tone: "cash" },
      ],
    },
    steps: [
      step("chart", "Choose a view", "In & out, Expenses, Income, or Today"),
      step("calendar", "Pick a period", "Week, month, year, or a range"),
      step("person", "Entered by", "Open a person to see their expenses"),
    ],
    tips: [
      tip("person", "Entered by shows who added each expense. Open a person to see their entries by date."),
      tip("lock", "The month sheet lists what is still open. Close the month from there when you are ready."),
      tip("pdf", "Open Statement for a monthly or yearly summary to share."),
    ],
  },
  statement: {
    lead: "A summary of money in, money out, and investments.",
    diagram: {
      kind: "tiles",
      title: "Two kinds of statement",
      tiles: [
        { label: "Month", note: "One calendar month", icon: "calendar", tone: "bank" },
        { label: "Year", note: "January to December", icon: "pdf", tone: "in" },
      ],
    },
    steps: [
      step("pdf", "Open Statement", "From Reports"),
      step("calendar", "Pick a period", "Month or Year"),
      step("share", "Share", "Send it as a PDF"),
    ],
    tips: [tip("calendar", "Spread payments count an equal share in each covered month.")],
  },
  search: {
    lead: "Find any expense, income, loan, or investment.",
    steps: [
      step("search", "Open Search", "From the top bar"),
      step("pencil", "Type", "A word, name, or amount"),
      step("next", "Open a result", "Goes straight to the entry"),
    ],
    tips: [tip("search", "Results include expenses, income, money owed, and mutual funds.")],
  },
  review: {
    lead: "Discuss flagged entries and clear them.",
    diagram: {
      kind: "move",
      title: "Flag, discuss, clear",
      from: { label: "Flagged entry", note: "Needs a question", icon: "flag", tone: "out" },
      via: "Discuss",
      to: { label: "Cleared", note: "Ready to lock", icon: "check", tone: "in" },
    },
    steps: [
      step("flag", "Flag", "Add a question to an entry", "out"),
      step("person", "Discuss", "Reply on the Review page"),
      step("check", "Clear", "Once it's answered"),
    ],
    tips: [tip("check", "You can clear several entries at once.")],
  },
  receipts: {
    lead: "See every receipt for a month in one place.",
    diagram: {
      kind: "move",
      title: "Fill in missing receipts",
      from: { label: "Missing receipt", note: "An expense", icon: "help", tone: "cash" },
      via: "Attach",
      to: { label: "Receipt saved", note: "Kept with the entry", icon: "paperclip", tone: "in" },
    },
    steps: [
      step("calendar", "Pick a month", "The month to check"),
      step("search", "Find gaps", "Choose Missing receipt"),
      step("paperclip", "Attach", "Add the missing receipt"),
    ],
    tips: [tip("paperclip", "Receipts can be attached to expenses.")],
  },
  bills: {
    lead: "Keep track of recurring monthly bills.",
    diagram: {
      kind: "move",
      title: "Paying a bill",
      from: { label: "Bill due", note: "Expected amount", icon: "calendar", tone: "cash" },
      via: "Mark paid",
      to: { label: "Expense", note: "Recorded in your books", icon: "cash", tone: "out" },
    },
    steps: [
      step("plus", "Add a bill", "Type, amount, and due day"),
      step("check", "Mark paid", "When you pay it"),
      step("save", "Confirm", "The amount and date paid"),
    ],
    tips: [tip("pause", "Pause a bill you don't need to track for a while."), tip("search", "Find looks through bill names, vendors, and types.")],
  },
  reminders: {
    lead: "Remember tasks and upcoming dates.",
    diagram: {
      kind: "tiles",
      title: "Who can see it",
      tiles: [
        { label: "Everyone", note: "Shared with the household", icon: "person", tone: "bank" },
        { label: "Only me", note: "Private to you", icon: "lock", tone: "cash" },
      ],
    },
    steps: [
      step("plus", "Add a reminder", "With its date"),
      step("refresh", "Repeat", "Choose whether it repeats"),
      step("eye", "Visible to", "Everyone or Only me"),
    ],
    tips: [tip("bell", "The bell at the top shows what is coming up."), tip("clock", "Snooze a reminder to deal with it later.")],
  },
  documents: {
    lead: "Store agreements, leases, licences, and other important papers.",
    diagram: {
      kind: "move",
      title: "Never miss a renewal",
      from: { label: "Document", note: "With an expiry date", icon: "document", tone: "bank" },
      via: "Nears expiry",
      to: { label: "Reminder", note: "Shows up for you", icon: "bell", tone: "cash" },
    },
    steps: [
      step("plus", "Add a document", "And choose its type"),
      step("upload", "Upload", "The file"),
      step("calendar", "Expiry date", "If it has one"),
    ],
    tips: [tip("archive", "Archive documents you no longer need and restore them later.")],
  },
  assets: {
    lead: "List vehicles, appliances, and other long-lasting items.",
    diagram: {
      kind: "decline",
      title: "Value over its useful life",
      example: true,
      caption: "₹60,000 over 60 months, ₹1,000 less each month",
      points: [
        { label: "Bought", value: "₹60K", share: 100 },
        { label: "1 year", value: "₹48K", share: 80 },
        { label: "2 years", value: "₹36K", share: 60 },
        { label: "3 years", value: "₹24K", share: 40 },
        { label: "4 years", value: "₹12K", share: 20 },
        { label: "5 years", value: "₹0", share: 0 },
      ],
    },
    steps: [
      step("plus", "Add an asset", "Name, date, and cost"),
      step("clock", "Useful life", "Optional, in months"),
      step("cash", "Record a sale", "If you sell it later"),
    ],
    tips: [tip("equipment", "Without a useful life, an asset stays at its cost."), tip("search", "Find looks through asset names and notes.")],
  },
  logins: {
    lead: "See the phones and computers signed in to your account.",
    diagram: {
      kind: "tiles",
      title: "What you can do",
      tiles: [
        { label: "Your devices", note: "Where you are signed in", icon: "person", tone: "bank" },
        { label: "Sign out", note: "A phone or computer you no longer use", icon: "signout", tone: "cash" },
      ],
    },
    steps: [step("person", "Open Signed-in devices", "From the Account section"), step("signout", "Sign out", "A device you no longer use")],
    tips: [tip("lock", "You can also sign out of every other device from Settings.")],
  },
  settings: {
    lead: "Change how My Pocket looks and works for you.",
    diagram: {
      kind: "tiles",
      title: "What you can change",
      tiles: [
        { label: "Expenses", note: "Payment, favorites, quick amounts", icon: "cash", tone: "out" },
        { label: "Display", note: "Theme, text size, hidden amounts", icon: "sun", tone: "in" },
        { label: "Navigation", note: "Start page, reports, and tabs", icon: "home", tone: "bank" },
        { label: "Notifications", note: "Reminders and summaries", icon: "bell", tone: "cash" },
        { label: "Account", note: "Face ID, password, other devices", icon: "lock", tone: "cash" },
      ],
    },
    steps: [step("more", "Open a section", "One group at a time"), step("check", "Change it", "Your choices save automatically")],
    tips: [
      tip("bell", "After you turn notifications on for this device, signing in again keeps them on and does not ask again."),
      tip("clock", `You're signed out after ${IDLE_MINUTES} idle minutes.`),
    ],
  },
  faceid: {
    lead: "Sign in on your phone with Face ID, a fingerprint, or face unlock.",
    diagram: {
      kind: "move",
      title: "Next time you sign in",
      from: { label: "Sign-in screen", note: "Welcome back", icon: "person" },
      via: "Unlock",
      to: { label: "Your books", note: "No password to type", icon: "unlock", tone: "in" },
    },
    steps: [
      step("settings", "Open Settings", "On your phone"),
      step("lock", "Turn it on", "Under Account"),
      step("check", "Confirm", "Your password, once"),
    ],
    tips: [tip("lock", "Your password still works whenever you need it."), tip("help", "This is available on phones and tablets only.")],
  },
};

export function visualText(id: string): string {
  const visual = HELP_VISUALS[id];
  if (!visual) return "";
  const parts: string[] = [visual.lead];
  for (const item of visual.steps) parts.push(item.title, item.note);
  for (const item of visual.tips) parts.push(item.text);
  const d = visual.diagram;
  if (d) {
    parts.push(d.title);
    const nodes: HelpNode[] =
      d.kind === "flow" ? [...d.rows.flat(), ...(d.total ? [d.total] : []), ...(d.split ?? [])]
      : d.kind === "move" ? [d.from, d.to, ...(d.then ?? [])]
      : d.kind === "tiles" ? d.tiles
      : d.kind === "months" ? [d.payment]
      : [];
    for (const node of nodes) parts.push(node.label, node.note ?? "");
    if (d.kind === "move") parts.push(d.via, d.caption ?? "");
    if (d.kind === "months" || d.kind === "decline") parts.push(d.caption);
  }
  return parts.join(" ");
}
