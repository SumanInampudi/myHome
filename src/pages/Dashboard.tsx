import { BankLogo } from "../bankLogos";
import { useSettings } from "../settings";
import { Link } from "react-router-dom";
import { banksOf, cardsOf, owedOn, type Account } from "../accounts";
import { api } from "../api";
import { DeskHome } from "../components/desktop/DeskHome";
import { useDesktop } from "../components/desktop/dock";
import { PageHelp } from "../components/help/PageHelp";
import { SinceOpened } from "../components/SinceOpened";
import { TodayList } from "../components/TodayList";
import { CountMoney } from "../components/CountMoney";
import { Banner, Boot, Button, useTitle } from "../components/ui";
import { money } from "../format";
import { useLoad } from "../useLoad";

type OverviewData = {
  cashCents: number;
  bankCents: number;
  expensesCents: number;
  accounts: Account[];
  owedCents: number;
  dueCents: number;
  investedCents: number;
};

function share(value: number, total: number): number {
  if (total <= 0 || value <= 0) return 0;
  return (value / total) * 100;
}

const BANK_TONES = ["in", "bank-b", "bank-c"];

export function Dashboard() {
  const { data, error, loading, reload } = useLoad(() => api<OverviewData>("/api/overview"));
  const { cardReminderDays } = useSettings();
  const desktop = useDesktop();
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

  const bankCents = data.bankCents;
  const cashCents = data.cashCents;
  const owedCents = data.owedCents;
  const oweCents = data.dueCents;
  const expensesCents = data.expensesCents;
  const investedCents = data.investedCents;
  const banks = banksOf(data.accounts ?? []);
  const bankHeld = Math.max(bankCents, 0);
  const cashHeld = Math.max(cashCents, 0);
  const cashInHand = bankHeld + cashHeld;
  const cards = cardsOf(data.accounts ?? []);
  const cardCents = cards.reduce((sum, card) => sum + owedOn(card), 0);
  const scaleMax = Math.max(cashInHand, oweCents + cardCents, 1);
  const netCents = bankCents + cashCents;
  const afterSettleCents = netCents - oweCents - cardCents;

  if (desktop) return <DeskHome data={data} />;

  return (
    <div className="page overview-page">
      <header className="page-head">
        <h1>Overview</h1>
        <PageHelp />
      </header>
      <SinceOpened />
      <TodayList cards={cards} cardReminderDays={cardReminderDays} />

      <section className={netCents < 0 ? "worth-card down" : "worth-card"} aria-label="Financial overview">
        <div className="worth-hero">
          <span>Net</span>
          <strong className={netCents < 0 ? "out" : "in"}><CountMoney cents={netCents} fromZero splitPaise /></strong>
          <small>Bank + Cash</small>
          <p className="worth-after">
            After I settle
            <b className={afterSettleCents < 0 ? "out" : "in"}>{money(afterSettleCents)}</b>
          </p>
        </div>

        <div className="worth-block">
          <p className="worth-kicker">Banks and cash</p>
          <div className="bank-cards">
            {(banks.length > 0 ? banks : [{ id: "bank", name: "Bank", balanceCents: bankCents }]).map((bank, index) => (
              <Link
                key={bank.id}
                to={banks.length > 0 ? `/books/cash?account=${encodeURIComponent(bank.id)}` : "/books/cash"}
                className={`bank-card ${BANK_TONES[index % BANK_TONES.length]}`}
              >
                <span>
                  <BankLogo name={bank.name} fallback={<i className={`fin-dot ${BANK_TONES[index % BANK_TONES.length]}`} />} /> {bank.name}
                </span>
                <strong className={bank.balanceCents < 0 ? "out" : undefined}>{money(bank.balanceCents)}</strong>
                <i className="worth-share-track" aria-hidden="true">
                  <i className={BANK_TONES[index % BANK_TONES.length]} style={{ width: `${share(Math.max(bank.balanceCents, 0), cashInHand || 1)}%` }} />
                </i>
              </Link>
            ))}
            <Link to="/books/cash?account=cash" className="bank-card cash">
              <span>
                <i className="fin-dot cash" /> Cash
              </span>
              <strong className={cashCents < 0 ? "out" : undefined}>{money(cashCents)}</strong>
              <i className="worth-share-track" aria-hidden="true">
                <i className="cash" style={{ width: `${share(cashHeld, cashInHand || 1)}%` }} />
              </i>
            </Link>
          </div>
        </div>

        <div className="worth-block">
          <p className="worth-kicker">What you have</p>
          <Link to="/books/investments" className="worth-row">
            <span><i className="fin-dot fund" /> Investments</span>
            <strong>{money(investedCents)}</strong>
          </Link>
          <Link to="/books/receivables" className="worth-row">
            <span><i className="fin-dot owed" /> Owed to me</span>
            <strong className="owed">{money(owedCents)}</strong>
          </Link>
        </div>

        <div className="worth-block">
          <p className="worth-kicker">What you owe</p>
          <div className="worth-bar owe-track" aria-hidden="true">
            {oweCents + cardCents > 0 ? <i className="out" style={{ width: `${share(oweCents + cardCents, scaleMax)}%` }} /> : null}
          </div>
          <Link to="/books/payables" className="worth-row">
            <span><i className="fin-dot out" /> I owe</span>
            <strong className="out">{money(oweCents)}</strong>
          </Link>
          {cards.length > 0 ? (
            <Link to={`/books/cash?account=${encodeURIComponent(cards[0].id)}`} className="worth-row">
              <span><i className="fin-dot out" /> Credit cards</span>
              <strong className="out">{money(cardCents)}</strong>
            </Link>
          ) : null}
        </div>

        <Link to="/books/expenses" className="worth-row expense-row">
          <span><i className="fin-dot out" /> Expenses</span>
          <strong className="out">{money(expensesCents)}</strong>
        </Link>
      </section>

    </div>
  );
}
