import type { IconName } from "./components/ui/Icon";
import { IDLE_MINUTES } from "./idle";
import { MAX_RECEIPTS } from "./receipts";

export type HelpTopic = {
  id: string;
  group: string;
  title: string;
  icon: IconName;
  to: string;
  page: string;
  about: string;
  steps: string[];
  tips: string[];
};

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: "money",
    group: "Getting started",
    title: "How money moves",
    icon: "home",
    to: "/books",
    page: "Overview",
    about: "Overview shows what you have in banks and cash, what you have invested or lent, and what you owe.",
    steps: ["Add banks and credit cards on Cash & bank.", "Record income and expenses as they happen.", "Check bills, card dues, and documents from Today."],
    tips: [
      "Use the eye button at the top to hide or show amounts.",
      "Today lists bills, card dues, documents, reviews, and reminders that need you.",
      "Since you last opened shows what someone else changed since your previous visit on this device.",
    ],
  },
  {
    id: "expenses",
    group: "Books",
    title: "Expenses",
    icon: "cash",
    to: "/books/expenses",
    page: "Expenses",
    about: "Record what the household spends, day by day.",
    steps: ["Pick the day the money was paid.", "Enter the amount and choose how it was paid.", "Choose a type, add a note or receipt if you have one, and save."],
    tips: [
      "Quick add lets you enter several expenses for the same day and save them together.",
      "Pay from a bank, cash, or a credit card.",
      "Turn on Spread over months for a payment that covers a longer period, such as a yearly premium.",
      `You can attach up to ${MAX_RECEIPTS} receipts to an expense.`,
      "If you save without a receipt, Add receipt on the saved message opens the file picker.",
      "My Pocket warns you when an expense looks like one already saved.",
      "Lock an expense once it's final. Locked expenses can't be changed.",
      "Find jumps across every expense by type, note, or amount.",
      "On a phone, swipe a line to flag, lock, edit, or open the receipt.",
    ],
  },
  {
    id: "spread",
    group: "Books",
    title: "Payments spread over months",
    icon: "calendar",
    to: "/books/expenses",
    page: "Expenses",
    about: "Use this when one payment covers several months, such as a year's insurance paid at once.",
    steps: ["Add the expense for the full amount on the day you paid.", "Turn on Spread over months.", "Choose how many months it covers and the month it starts."],
    tips: [
      "The full amount leaves the bank, cash, or card on the payment date.",
      "Reports and the monthly statement count an equal share in each covered month.",
      "No extra expenses are created. The Expenses list still shows the full amount on the payment date.",
    ],
  },
  {
    id: "income",
    group: "Books",
    title: "Income",
    icon: "bank",
    to: "/books/revenue",
    page: "Income",
    about: "Record money that comes into the household.",
    steps: ["Add an income entry with its date and amount.", "Choose the income type.", "Choose the bank or cash it went into, then save."],
    tips: ["Income types can be added from Income types in the menu.", "Find jumps across income by type, note, or amount.", "On a phone, swipe a line to flag, lock, or edit it."],
  },
  {
    id: "cash",
    group: "Books",
    title: "Cash & bank",
    icon: "wallet",
    to: "/books/cash",
    page: "Cash & bank",
    about: "Keep bank balances, cash, and credit cards in one place.",
    steps: ["Add a bank or card.", "Transfer money between accounts when it actually moves.", "Record card payments when you pay the bill."],
    tips: ["Credit card spends do not leave the bank until you pay the card.", "Due dates appear on Overview and in reminders.", "Find looks through the selected account by title, note, or amount.", "On a phone, swipe a transfer to edit or lock it."],
  },
  {
    id: "investments",
    group: "Books",
    title: "Investments",
    icon: "invest",
    to: "/books/investments",
    page: "Investments",
    about: "Track mutual funds and other investments.",
    steps: ["Add a fund.", "Record a purchase or a sale.", "Keep the amount paid from the bank it left."],
    tips: ["A purchase is not an expense. It moves money from the bank into the investment."],
  },
  {
    id: "owed",
    group: "Books",
    title: "Owed to me",
    icon: "labour",
    to: "/books/receivables",
    page: "Owed to me",
    about: "Track money other people still owe you.",
    steps: ["Add the person, date, and amount.", "Record repayments as they come in.", "Lock the entry when the details are final."],
    tips: ["Interest, if any, is worked out from the rate you set.", "Find looks through people, notes, and amounts.", "On a phone, swipe a line to repay, edit, or lock it."],
  },
  {
    id: "owe",
    group: "Books",
    title: "I owe",
    icon: "owe",
    to: "/books/payables",
    page: "I owe",
    about: "Track money you still owe other people.",
    steps: ["Add the person, date, and amount.", "Record payments as you make them.", "Lock the entry when the details are final."],
    tips: ["Paying someone is recorded here and leaves the bank or cash you chose.", "Find looks through people, notes, and amounts.", "On a phone, swipe a line to pay, edit, or lock it."],
  },
  {
    id: "reports",
    group: "Books",
    title: "Reports",
    icon: "chart",
    to: "/books/reports",
    page: "Reports",
    about: "See how the household is doing over time.",
    steps: ["Choose In & out, Expenses, Income, or Today.", "Pick a period.", "On Spending, open Entered by to see who added each expense."],
    tips: [
      "Entered by shows who added each expense. Open a person to see their entries by date.",
      "The month sheet lists what is still open. Close the month from there when you are ready.",
      "Open Statement for a monthly or yearly summary to share.",
    ],
  },
  {
    id: "statement",
    group: "Books",
    title: "Statement",
    icon: "pdf",
    to: "/books/statement",
    page: "Statement",
    about: "A summary of money in, money out, and investments.",
    steps: ["Open Statement from Reports.", "Choose Month or Year and pick the period.", "Use Share to send it as a PDF."],
    tips: ["Spread payments count an equal share in each covered month."],
  },
  {
    id: "search",
    group: "Books",
    title: "Search",
    icon: "search",
    to: "/books/search",
    page: "Search",
    about: "Find any expense, income, loan, or investment.",
    steps: ["Open Search from the top bar.", "Type a word, name, or amount.", "Select a result to open that entry."],
    tips: ["Results include expenses, income, money owed, and mutual funds."],
  },
  {
    id: "review",
    group: "Daily",
    title: "Review",
    icon: "flag",
    to: "/books/review",
    page: "Review",
    about: "Discuss flagged entries and clear them.",
    steps: ["Open an expense, income, or investment and flag it for review with a question.", "Reply in the conversation on the Review page.", "Clear the entry once the question is answered."],
    tips: ["You can clear several entries at once."],
  },
  {
    id: "receipts",
    group: "Daily",
    title: "Receipts",
    icon: "paperclip",
    to: "/books/receipts",
    page: "Receipts",
    about: "See every receipt for a month in one place.",
    steps: ["Pick a month.", "Choose Missing receipt to find entries without one.", "Attach the missing receipt."],
    tips: ["Receipts can be attached to expenses and investments."],
  },
  {
    id: "bills",
    group: "Daily",
    title: "Bills",
    icon: "calendar",
    to: "/books/bills",
    page: "Bills",
    about: "Keep track of recurring monthly bills.",
    steps: ["Add a bill with its expense type, expected amount, and due day.", "When you pay it, choose Mark paid.", "Confirm the amount and date paid."],
    tips: ["Marking a bill paid records it as an expense.", "Pause a bill you don't need to track for a while.", "Find looks through bill names, vendors, and types.", "On a phone, swipe a bill to mark it paid, pause it, or edit it."],
  },
  {
    id: "reminders",
    group: "Daily",
    title: "Reminders",
    icon: "bell",
    to: "/books/reminders",
    page: "Reminders",
    about: "Remember tasks and upcoming dates.",
    steps: ["Add a reminder and its date.", "Choose whether it repeats.", "Set Visible to Everyone or Only me."],
    tips: ["Only me reminders are private to you.", "You can snooze a reminder to deal with it later.", "The bell at the top shows what is coming up."],
  },
  {
    id: "documents",
    group: "Records",
    title: "Documents",
    icon: "document",
    to: "/books/documents",
    page: "Documents",
    about: "Store agreements, leases, licences, and other important papers.",
    steps: ["Add a document and choose its type.", "Upload the file.", "Add an expiry date if it has one."],
    tips: ["Expiring documents show up in reminders.", "Archive documents you no longer need and restore them later."],
  },
  {
    id: "assets",
    group: "Records",
    title: "Assets",
    icon: "equipment",
    to: "/books/assets",
    page: "Assets",
    about: "List vehicles, appliances, and other long-lasting items.",
    steps: ["Add an asset with its name, purchase date, and cost.", "Optionally enter its useful life in months.", "Record a sale if you sell it later."],
    tips: ["With a useful life set, the asset's value goes down each month.", "Find looks through asset names and notes.", "On a phone, swipe an asset to edit or remove it."],
  },
  {
    id: "logins",
    group: "Account",
    title: "Signed-in devices",
    icon: "person",
    to: "/books/logins",
    page: "Signed-in devices",
    about: "See the phones and computers signed in to your account.",
    steps: ["Open Signed-in devices from the Account section.", "Sign out a device you no longer use."],
    tips: ["You can also sign out of every other device from Settings."],
  },
  {
    id: "settings",
    group: "Account",
    title: "Settings",
    icon: "settings",
    to: "/books/settings",
    page: "Settings",
    about: "Change how My Pocket looks and works for you.",
    steps: ["Open one section.", "Change what you need. Your choices save automatically."],
    tips: [
      "Set a default payment method, favorite expense types, and quick amounts in Expenses.",
      "Change your password, Face ID, or sign out of your other devices in Account.",
      "Choose which notifications you receive.",
      "After you turn notifications on for this device, signing in again keeps them on and does not ask again.",
      `You're signed out after ${IDLE_MINUTES} idle minutes.`,
    ],
  },
  {
    id: "faceid",
    group: "Account",
    title: "Face ID sign-in",
    icon: "lock",
    to: "/books/settings#account",
    page: "Settings",
    about: "Sign in on your phone with Face ID, a fingerprint, or face unlock.",
    steps: ["Open Settings on your phone.", "Open Account.", "Turn on the sign-in switch.", "Confirm your password once."],
    tips: ["This is available on phones and tablets only.", "Your password still works whenever you need it."],
  },
];

export const HELP_QUESTIONS: { question: string; topic: string }[] = [
  { question: "How do I spread a yearly payment?", topic: "spread" },
  { question: "Where do card dues show?", topic: "cash" },
  { question: "How do I add several expenses?", topic: "expenses" },
  { question: "How do I use Face ID?", topic: "faceid" },
];

export function helpTopic(id: string | null): HelpTopic | undefined {
  return HELP_TOPICS.find((topic) => topic.id === id);
}

export function helpForPath(path: string): HelpTopic | undefined {
  const clean = path.replace(/\/+$/, "");
  return HELP_TOPICS.find((topic) => topic.to === clean || topic.to.startsWith(`${clean}#`));
}

export function searchHelp(query: string, extra: (id: string) => string = () => ""): HelpTopic[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return HELP_TOPICS;
  return HELP_TOPICS.filter((topic) => {
    const text = [topic.title, topic.group, topic.about, ...topic.steps, ...topic.tips, extra(topic.id)].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export function groupHelp(topics: HelpTopic[]): { group: string; topics: HelpTopic[] }[] {
  const groups: { group: string; topics: HelpTopic[] }[] = [];
  for (const topic of topics) {
    const last = groups[groups.length - 1];
    if (last?.group === topic.group) last.topics.push(topic);
    else groups.push({ group: topic.group, topics: [topic] });
  }
  return groups;
}
