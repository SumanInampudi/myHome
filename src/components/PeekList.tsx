import type { ReactNode } from "react";

export function PeekList({ children }: { children: ReactNode }) {
  return <ul className="peek-list">{children}</ul>;
}

export function PeekRow({
  title,
  meta,
  value,
  lead,
  onOpen,
}: {
  title: ReactNode;
  meta?: ReactNode;
  value?: ReactNode;
  lead?: ReactNode;
  onOpen: () => void;
}) {
  return (
    <li>
      <button type="button" className="peek-row" onClick={onOpen}>
        {lead ? <span className="peek-lead">{lead}</span> : null}
        <span className="peek-copy">
          <strong>{title}</strong>
          {meta ? <small>{meta}</small> : null}
        </span>
        {value ? <b>{value}</b> : null}
      </button>
    </li>
  );
}

export function DetailList({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="detail-list">
      {rows.map((row) => (
        <div key={row.label}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
