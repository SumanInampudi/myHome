import type { ReactNode } from "react";
import { useDesktop } from "./desktop/dock";
import { SwipeHint } from "./SwipeHint";
import { SwipeRow, type SwipeAction } from "./SwipeRow";

export function PeekList({ children, swipe = false }: { children: ReactNode; swipe?: boolean }) {
  return (
    <>
      {swipe ? <SwipeHint /> : null}
      <ul className="peek-list">{children}</ul>
    </>
  );
}

export function PeekRow({
  title,
  meta,
  value,
  lead,
  onOpen,
  swipeId,
  swipeStart = [],
  swipeEnd = [],
}: {
  title: ReactNode;
  meta?: ReactNode;
  value?: ReactNode;
  lead?: ReactNode;
  onOpen: () => void;
  swipeId?: string;
  swipeStart?: SwipeAction[];
  swipeEnd?: SwipeAction[];
}) {
  const desktop = useDesktop();
  const row = (
    <button type="button" className="peek-row" onClick={onOpen}>
      {lead ? <span className="peek-lead">{lead}</span> : null}
      <span className="peek-copy">
        <strong>{title}</strong>
        {meta ? <small>{meta}</small> : null}
      </span>
      {value ? <b>{value}</b> : null}
    </button>
  );
  const enabled = Boolean(swipeId) && !desktop && swipeStart.length + swipeEnd.length > 0;
  return (
    <li>
      {enabled && swipeId ? (
        <SwipeRow id={swipeId} enabled start={swipeStart} end={swipeEnd}>
          {row}
        </SwipeRow>
      ) : (
        row
      )}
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
