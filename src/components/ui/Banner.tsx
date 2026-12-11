import { memo, type ReactNode } from "react";

export const Banner = memo(function Banner({ tone, children }: { tone: "error" | "ok"; children: ReactNode }) {
  return (
    <div className={`banner ${tone}`} role={tone === "error" ? "alert" : "status"}>
      {children}
    </div>
  );
});
