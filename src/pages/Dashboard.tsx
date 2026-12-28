import { Link } from "react-router-dom";
import { banksOf, type Account } from "../accounts";
import { api } from "../api";
import { Banner, Boot, Button, Icon, useTitle } from "../components/ui";
import { expiryText, useDocumentAlerts } from "../documentAlerts";
import { money } from "../format";
import { useLoad } from "../useLoad";

type ReceivablesSummary = {
  totalOwedCents: number;
};

type PayablesSummary = {
  totalDueCents: number;
};

type CashSummary = {
  cashCents: number;
  bankCents: number;
  expensesCents: number;
  accounts?: Account[];
};

type FundsSummary = {
  investedCents: number;
};

type OverviewData = {
  cash: CashSummary;
  receivables: ReceivablesSummary;
  payables: PayablesSummary;
  funds: FundsSummary;
};

function share(value: number, total: number): number {
  if (total <= 0 || value <= 0) return 0;
  return (value / total) * 100;
}

const BANK_TONES = ["in", "bank-b", "bank-c"];

function ShareRow({
  to,
  label,
  cents,
  tone,
  held,
  total,
  valueClass,
}: {
  to: string;
  label: string;
  cents: number;
  tone: string;
  held: number;
  total: number;
  valueClass?: string;
}) {
  return (
    <Link to={to} className="worth-row worth-share">
      <span>
        <i className={`fin-dot ${tone}`} /> {label}
      </span>
      <strong className={valueClass ?? (cents < 0 ? "out" : undefined)}>{money(cents)}</strong>
      <i className="worth-share-track" aria-hidden="true">
        <i className={tone} style={{ width: `${share(held, total)}%` }} />
      </i>
    </Link>
  );
}

export function Dashboard() {
  const { data, error, loading, reload } = useLoad<OverviewData>(async () => {
    const [cash, receivables, payables, funds] = await Promise.all([
      api<CashSummary>("/api/cash"),
      api<ReceivablesSummary>("/api/receivables"),
      api<PayablesSummary>("/api/payables"),
      api<FundsSummary>("/api/funds"),
    ]);
    return { cash, receivables, payables, funds };
  });
  const documentAlerts = useDocumentAlerts();
  useTitle("Overview · My Pocket");

  if (loading) return <Boot inline label="Loading…" />;
  if (error || !data) {
    return (
      <div className="page">
        <Banner tone="error">{error || "Could not load overview."}</Banner>
        <Button onClick={() => void reload()}>Try again</Button>
      </div>
    );
  }

  const bankCents = data.cash.bankCents;
  const cashCents = data.cash.cashCents;
  const owedCents = data.receivables.totalOwedCents;
  const oweCents = data.payables.totalDueCents;
  const expensesCents = data.cash.expensesCents;
  const investedCents = data.funds.investedCents;
  const banks = banksOf(data.cash.accounts ?? []);
  const bankHeld = Math.max(bankCents, 0);
  const cashHeld = Math.max(cashCents, 0);
  const investedHeld = Math.max(investedCents, 0);
  const haveCents = bankHeld + cashHeld + investedHeld + owedCents;
  const scaleMax = Math.max(haveCents, oweCents, 1);
  const netCents = bankCents + cashCents + investedCents;
  const afterSettleCents = netCents - oweCents;

  return (
    <div className="page overview-page">
      <header className="page-head">
        <h1>Overview</h1>
      </header>

      <section className="worth-card" aria-label="Financial overview">
        <div className="worth-hero">
          <span>Net</span>
          <strong className={netCents < 0 ? "out" : "in"}>{money(netCents)}</strong>
          <small>Bank + Cash + Investments</small>
          <p className="worth-after">
            After I settle
            <b className={afterSettleCents < 0 ? "out" : "in"}>{money(afterSettleCents)}</b>
          </p>
        </div>

        <div className="worth-block">
          <p className="worth-kicker">What you have</p>
          <div className="worth-bar" aria-hidden="true">
            {banks.map((bank, index) =>
              bank.balanceCents > 0 ? (
                <i key={bank.id} className={BANK_TONES[index % BANK_TONES.length]} style={{ width: `${share(bank.balanceCents, haveCents)}%` }} />
              ) : null,
            )}
            {banks.length === 0 && bankHeld > 0 ? <i className="in" style={{ width: `${share(bankHeld, haveCents)}%` }} /> : null}
            {cashHeld > 0 ? <i className="cash" style={{ width: `${share(cashHeld, haveCents)}%` }} /> : null}
            {investedHeld > 0 ? <i className="fund" style={{ width: `${share(investedHeld, haveCents)}%` }} /> : null}
            {owedCents > 0 ? <i className="owed" style={{ width: `${share(owedCents, haveCents)}%` }} /> : null}
          </div>
          {banks.length > 0
            ? banks.map((bank, index) => (
                <ShareRow
                  key={bank.id}
                  to={`/books/cash?account=${encodeURIComponent(bank.id)}`}
                  label={bank.name}
                  cents={bank.balanceCents}
                  tone={BANK_TONES[index % BANK_TONES.length]}
                  held={Math.max(bank.balanceCents, 0)}
                  total={haveCents}
                />
              ))
            : (
                <ShareRow to="/books/cash" label="Bank" cents={bankCents} tone="in" held={bankHeld} total={haveCents} valueClass={bankCents < 0 ? "out" : "in"} />
              )}
          <ShareRow to="/books/cash?account=cash" label="Cash" cents={cashCents} tone="cash" held={cashHeld} total={haveCents} />
          <ShareRow to="/books/investments" label="Investments" cents={investedCents} tone="fund" held={investedHeld} total={haveCents} valueClass={undefined} />
          <ShareRow to="/books/receivables" label="Owed to me" cents={owedCents} tone="owed" held={Math.max(owedCents, 0)} total={haveCents} valueClass="owed" />
        </div>

        <div className="worth-block">
          <p className="worth-kicker">What you owe</p>
          <div className="worth-bar owe-track" aria-hidden="true">
            {oweCents > 0 ? <i className="out" style={{ width: `${share(oweCents, scaleMax)}%` }} /> : null}
          </div>
          <Link to="/books/payables" className="worth-row">
            <span><i className="fin-dot out" /> I owe</span>
            <strong className="out">{money(oweCents)}</strong>
          </Link>
        </div>

        <Link to="/books/expenses" className="worth-row expense-row">
          <span><i className="fin-dot out" /> Expenses</span>
          <strong className="out">{money(expensesCents)}</strong>
        </Link>
      </section>

      {documentAlerts.count > 0 ? (
        <section className="doc-reminders" aria-label="Documents expiring soon">
          <header>
            <h2>
              <Icon name="document" /> Documents
            </h2>
            <Link className="text-btn" to="/books/documents">
              {documentAlerts.count === 1 ? "1 expiring soon" : `${documentAlerts.count} expiring soon`}
            </Link>
          </header>
          <ul>
            {documentAlerts.items.slice(0, 3).map((item) => (
              <li key={item.id}>
                <Link to={`/books/documents?focus=${item.id}`}>
                  <span>{item.title}</span>
                  <b className={item.daysLeft < 0 ? "expired" : undefined}>{expiryText(item.daysLeft)}</b>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
