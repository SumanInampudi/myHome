import { getSettings } from "./settings";
import { BankLogo, BankPick } from "./bankLogos";
import { Icon } from "./components/ui";

export type CardInfo = {
  limitCents: number | null;
  statementDay: number | null;
  dueDay: number | null;
  cycle: { dueOn: string; daysLeft: number; statementOn: string | null; dueCents: number } | null;
};
export type Account = { id: string; name: string; kind: "cash" | "bank" | "card"; openingCents: number; balanceCents: number; card?: CardInfo };
export type AccountList = { openingOn: string | null; accounts: Account[] };

export const CASH_ACCOUNT = "cash";
export const MAIN_BANK = "bank";
const LAST_BANK_KEY = "mypocket-last-bank";
const LAST_CARD_KEY = "mypocket-last-card";
export const CARD_METHOD = "pm-card";

export function cardsOf(accounts: Account[]): Account[] {
  return accounts.filter((account) => account.kind === "card");
}

export function owedOn(card: Account): number {
  return Math.max(0, -card.balanceCents);
}

export function lastCard(accounts: Account[]): string {
  const cards = cardsOf(accounts);
  let saved = "";
  try {
    saved = localStorage.getItem(LAST_CARD_KEY) ?? "";
  } catch {
    saved = "";
  }
  const preferred = getSettings().accountId;
  if (cards.some((card) => card.id === preferred)) return preferred;
  return cards.some((card) => card.id === saved) ? saved : (cards[0]?.id ?? "");
}

export function rememberCard(id: string): void {
  try {
    localStorage.setItem(LAST_CARD_KEY, id);
  } catch {
    // Private mode: the next entry just starts on the first card.
  }
}

export function dueText(daysLeft: number): string {
  if (daysLeft <= 0) return "due today";
  if (daysLeft === 1) return "due tomorrow";
  return `due in ${daysLeft} days`;
}

export function banksOf(accounts: Account[]): Account[] {
  return accounts.filter((account) => account.kind === "bank");
}

/** Same rule as the server: a payment method named with "cash" is Cash, anything else goes through a bank. */
export function isCashMethod(name: string): boolean {
  return name.toLowerCase().includes("cash");
}

export function lastBank(accounts: Account[]): string {
  const banks = banksOf(accounts);
  let saved = "";
  try {
    saved = localStorage.getItem(LAST_BANK_KEY) ?? "";
  } catch {
    saved = "";
  }
  const preferred = getSettings().accountId;
  if (banks.some((bank) => bank.id === preferred)) return preferred;
  return banks.some((bank) => bank.id === saved) ? saved : (banks[0]?.id ?? MAIN_BANK);
}

export function rememberBank(id: string): void {
  try {
    localStorage.setItem(LAST_BANK_KEY, id);
  } catch {
    // Private mode: the next entry just starts on the first bank.
  }
}

export function accountName(accounts: Account[], id: string): string {
  return accounts.find((account) => account.id === id)?.name ?? (id === CASH_ACCOUNT ? "Cash" : "Bank");
}

export function BankChips({ banks, value, onChange, label }: { banks: Account[]; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <div className="site-bank-pick">
      <span className="site-chip-label">{label}</span>
      <div className="site-type-chips site-pay-chips" role="group" aria-label={label}>
        {banks.map((bank) => (
          <button
            key={bank.id}
            type="button"
            className={value === bank.id ? "on" : undefined}
            aria-pressed={value === bank.id}
            title={bank.name}
            onClick={() => onChange(bank.id)}
          >
            {bank.kind === "card" ? <Icon name="card" /> : <BankLogo name={bank.name} fallback={<Icon name="bank" />} />}
            <small>{bank.name}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

export function AccountSelect({
  accounts,
  value,
  onChange,
  noneLabel,
  withCards = false,
}: {
  accounts: Account[];
  value: string;
  onChange: (id: string) => void;
  noneLabel?: string;
  withCards?: boolean;
}) {
  const usable = withCards ? accounts : accounts.filter((account) => account.kind !== "card");
  const options = usable.length > 0 ? usable : [{ id: MAIN_BANK, name: "Bank" }, { id: CASH_ACCOUNT, name: "Cash" }];
  const chosen = usable.find((account) => account.id === value);
  return (
    <BankPick name={chosen?.kind === "bank" ? chosen.name : null}>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {noneLabel ? <option value="">{noneLabel}</option> : null}
        {options.map((account) => (
          <option key={account.id} value={account.id}>
            {account.name}
          </option>
        ))}
      </select>
    </BankPick>
  );
}
