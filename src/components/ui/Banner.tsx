import { memo, type ReactNode } from "react";
import { maskAmounts } from "../../format";
import { useAmountsHidden } from "../../hideAmounts";

export const Banner = memo(function Banner({ tone, children }: { tone: "error" | "ok"; children: ReactNode }) {
  useAmountsHidden();
  return (
    <div className={`banner ${tone}`} role={tone === "error" ? "alert" : "status"}>
      {typeof children === "string" ? maskAmounts(children) : children}
    </div>
  );
});
