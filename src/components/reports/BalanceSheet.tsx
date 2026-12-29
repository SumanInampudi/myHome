import { PersonName } from "../Avatar";
import { money } from "../../format";

type PartnerLine = { name: string; totalCents: number };

export function BalanceSheet({
  cashCents,
  capitalCents,
  surplusCents,
  partners,
  assets,
}: {
  cashCents: number;
  capitalCents: number;
  surplusCents: number;
  partners: PartnerLine[];
  assets?: { count: number; costCents: number; bookCents: number };
}) {
  return (
    <section className="panel">
      <h2>Where the money sits</h2>
      <p className="equation">
        Cash <b>{money(cashCents)}</b> equals capital <b>{money(capitalCents)}</b>{" "}
        {surplusCents < 0 ? "minus a deficit of" : "plus a surplus of"} <b>{money(Math.abs(surplusCents))}</b>.
      </p>
      <p className="sheet-note">Cash is everything invested, plus revenue, minus expenses, through the end of this period.</p>
      {assets && assets.count > 0 ? (
        <div className="sheet-line asset-line">
          <span>
            Assets register · {assets.count} {assets.count === 1 ? "item" : "items"} · cost {money(assets.costCents)}
            <small>Book value after straight-line wear. Bought with expenses already counted above, so it is shown beside cash, not added to it.</small>
          </span>
          <b>{money(assets.bookCents)}</b>
        </div>
      ) : null}
      {partners.length > 0 ? (
        <ul className="partner-pills">
          {partners.map((partner, index) => (
            <li key={`${partner.name}-${index}`}>
              <span><PersonName name={partner.name} /></span>
              <b>{money(partner.totalCents)}</b>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">No capital recorded yet.</p>
      )}
    </section>
  );
}
