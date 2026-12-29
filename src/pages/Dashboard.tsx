import { BankLogo } from "../bankLogos";
import { useSettings } from "../settings";
import { Link } from "react-router-dom";
import { banksOf, cardsOf, dueText, owedOn, type Account } from "../accounts";
import { api } from "../api";
import { CountMoney } from "../components/CountMoney";
import { Banner, Boot, Button, Icon, useTitle } from "../components/ui";
import { expiryText, useDocumentAlerts } from "../documentAlerts";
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
  const documentAlerts = useDocumentAlerts();
  const { cardReminderDays } = useSettings();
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
  const cardsDue = cards
    .filter((card) => card.card?.cycle && card.card.cycle.dueCents > 0 && card.card.cycle.daysLeft <= cardReminderDays)
    .sort((a, b) => a.card!.cycle!.daysLeft - b.card!.cycle!.daysLeft);
  const scaleMax = Math.max(cashInHand, oweCents + cardCents, 1);
  const netCents = bankCents + cashCents;
  const afterSettleCents = netCents - oweCents - cardCents;

  return (
    <div className="page overview-page">
      <header className="page-head">
        <h1>Overview</h1>
      </header>

      {cardsDue.length > 0 ? (
        <section className="doc-reminders card-reminders" aria-label="Credit card payments due">
          <header>
            <h2>
              <Icon name="card" /> Card payments
            </h2>
          </header>
          <ul>
            {cardsDue.map((card) => (
              <li key={card.id}>
                <Link to={`/books/cash?account=${encodeURIComponent(card.id)}`}>
                  <span>
                    {card.name} · {money(card.card!.cycle!.dueCents)}
                  </span>
                  <b className={card.card!.cycle!.daysLeft <= 1 ? "expired" : undefined}>{dueText(card.card!.cycle!.daysLeft)}</b>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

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
