import { memo, type ReactNode } from "react";

export const Empty = memo(function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
});

export const Skeleton = memo(function Skeleton({ label = "Loading…", hero = false }: { label?: string; hero?: boolean }) {
  return (
    <div className="skeleton" role="status" aria-label={label}>
      {hero ? (
        <>
          <i className="skeleton-title" />
          <i className="skeleton-hero" />
        </>
      ) : null}
      <i className="skeleton-row" />
      <i className="skeleton-row" />
      <i className="skeleton-row" />
      <i className="skeleton-row short" />
    </div>
  );
});

export const Boot = memo(function Boot({ label = "Loading My Pocket…", inline = false }: { label?: string; inline?: boolean }) {
  if (inline) return <Skeleton label={label} hero />;
  return <p className="boot">{label}</p>;
});
