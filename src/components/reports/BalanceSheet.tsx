import { money } from "../../format";

type PartnerLine = { name: string; totalCents: number };

export function BalanceSheet({
  cashCents,
  capitalCents,
  surplusCents,
  partners,
}: {
  cashCents: number;
  capitalCents: number;
  surplusCents: number;
  partners: PartnerLine[];
}) {
  return (
    <section className="panel">
      <h2>Where the money sits</h2>
      <p className="equation">
        Cash <b>{money(cashCents)}</b> equals capital <b>{money(capitalCents)}</b>{" "}
        {surplusCents < 0 ? "minus a deficit of" : "plus a surplus of"} <b>{money(Math.abs(surplusCents))}</b>.
      </p>
      <p className="sheet-note">Cash is everything invested, plus revenue, minus expenses, through the end of this period.</p>
      {partners.length > 0 ? (
        <ul className="partner-pills">
          {partners.map((partner, index) => (
            <li key={`${partner.name}-${index}`}>
              <span>{partner.name}</span>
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
