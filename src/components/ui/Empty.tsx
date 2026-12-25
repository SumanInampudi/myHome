import { memo, type ReactNode } from "react";

export const Empty = memo(function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
});

export const Boot = memo(function Boot({ label = "Loading My Pocket…", inline = false }: { label?: string; inline?: boolean }) {
  return <p className={inline ? "boot inline" : "boot"}>{label}</p>;
});
