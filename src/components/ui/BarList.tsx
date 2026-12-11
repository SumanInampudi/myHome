import { memo } from "react";
import { money } from "../../format";
import { Empty } from "./Empty";

export const BarList = memo(function BarList({ rows, empty }: { rows: { name: string; totalCents: number }[]; empty: string }) {
  if (rows.length === 0) return <Empty>{empty}</Empty>;
  const max = Math.max(...rows.map((row) => row.totalCents), 1);
  return (
    <ul className="bars">
      {rows.map((row) => (
        <li key={row.name}>
          <div className="bar-label">
            <span>{row.name}</span>
            <b>{money(row.totalCents)}</b>
          </div>
          <div className="bar-track">
            <i style={{ width: `${(row.totalCents / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
});
