import type { ReactNode } from "react";
import { Icon } from "./ui/Icon";
import type { IconName } from "./ui/Icon";
import type { LedgerLog } from "../types";
import { formatDateTime } from "../format";

export function Tag({ tone, icon, children }: { tone?: "warn" | "info" | "ok"; icon?: IconName; children: ReactNode }) {
  return (
    <span className={tone ? `deposit-mark ${tone}` : "deposit-mark"}>
      {icon ? <Icon name={icon} /> : null}
      {children}
    </span>
  );
}

export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="desk-facts">
      {rows.filter(([, value]) => value).map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Note({ children }: { children?: ReactNode }) {
  return children ? <p className="quiet">{children}</p> : null;
}

export function Actions({ children }: { children: ReactNode }) {
  return <div className="form-actions">{children}</div>;
}

export function Action({ icon, pressed, onClick, children }: { icon: IconName; pressed?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={pressed ? "btn ghost small active" : "btn ghost small"} aria-pressed={pressed} onClick={onClick}>
      <Icon name={icon} /> {children}
    </button>
  );
}

export function EntryLog({ log }: { log: LedgerLog[] }) {
  if (!log.length) return <p className="quiet">No log was recorded.</p>;
  return (
    <ol className="entry-menu-log">
      {log.map((row, index) => (
        <li key={`${row.at}-${index}`}>
          <span>
            {row.action === "created" ? "Created" : "Modified"} by {row.actorName}
          </span>
          {row.at ? <time>{formatDateTime(row.at)}</time> : null}
          {row.detail ? <p>{row.detail}</p> : null}
        </li>
      ))}
    </ol>
  );
}
