import { useMemo, useState } from "react";
import { money } from "../../format";
import { constellation } from "../../visuals";
import { CategoryLabel } from "../NamedLabel";

const SIZE = 360;

export function Constellation({
  rows,
  title = "Category constellation",
  lede = "Circle size is spend · lines join types bought on the same day",
}: {
  rows: { day: string; name: string; totalCents: number }[];
  title?: string;
  lede?: string;
}) {
  const { nodes, links } = useMemo(() => constellation(rows, SIZE), [rows]);
  const [picked, setPicked] = useState<string | null>(null);
  const byName = new Map(nodes.map((node) => [node.name, node]));
  const maxDays = Math.max(...links.map((link) => link.days), 1);
  const active = picked ? byName.get(picked) : null;
  const partners = active
    ? links
        .filter((link) => link.a === active.name || link.b === active.name)
        .map((link) => ({ name: link.a === active.name ? link.b : link.a, days: link.days }))
    : [];

  return (
    <section className="panel constellation">
      <div className="panel-head">
        <h2>{title}</h2>
        <span>{lede}</span>
      </div>
      {nodes.length === 0 ? (
        <p className="empty">No activity in this period.</p>
      ) : (
        <div className="constellation-body">
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label="Expense types sized by spend">
            {links.map((link) => {
              const a = byName.get(link.a);
              const b = byName.get(link.b);
              if (!a || !b) return null;
              const lit = picked != null && (link.a === picked || link.b === picked);
              return (
                <line
                  key={`${link.a}-${link.b}`}
                  className={lit ? "lit" : picked ? "dim" : undefined}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  strokeWidth={1 + (link.days / maxDays) * 5}
                />
              );
            })}
            {nodes.map((node) => (
              <g
                key={node.name}
                className={picked === node.name ? "star on" : picked ? "star dim" : "star"}
                tabIndex={0}
                role="button"
                aria-label={`${node.name}: ${money(node.totalCents)} over ${node.days} days`}
                onMouseEnter={() => setPicked(node.name)}
                onFocus={() => setPicked(node.name)}
                onClick={() => setPicked((current) => (current === node.name ? null : node.name))}
              >
                <circle cx={node.x} cy={node.y} r={node.r} />
                <text x={node.x} y={node.y + node.r + 13} textAnchor="middle">
                  {node.name.length > 14 ? `${node.name.slice(0, 13)}…` : node.name}
                </text>
              </g>
            ))}
          </svg>
          <div className="constellation-info" aria-live="polite">
            {active ? (
              <>
                <b>
                  <CategoryLabel name={active.name} />
                </b>
                <strong>{money(active.totalCents)}</strong>
                <span>
                  {active.days} {active.days === 1 ? "day" : "days"} with spend
                </span>
                {partners.length ? (
                  <ul className="mini-list">
                    {partners.slice(0, 6).map((row) => (
                      <li key={row.name}>
                        <span>
                          with <CategoryLabel name={row.name} />
                        </span>
                        <b>
                          {row.days} {row.days === 1 ? "day" : "days"}
                        </b>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="quiet">Never on the same day as another type.</span>
                )}
              </>
            ) : (
              <span className="quiet">Hover or tap a circle to see its totals and which types share its days.</span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
