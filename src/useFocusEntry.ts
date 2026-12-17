import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

function todayReportPath(day: string | null) {
  const q = new URLSearchParams({ view: "today" });
  if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) q.set("day", day);
  return `/books/reports?${q}`;
}

/** Reads ?focus=<id>, clears it, and flashes that row once the entries are loaded.
 *  Optional ?from=today&day=YYYY-MM-DD sets a return path back to Today’s transactions. */
export function useFocusEntry(
  ready: boolean,
  has: (id: string) => boolean,
  onFound?: () => void,
): { flashId: string | null; returnTo: string | null } {
  const [params, setParams] = useSearchParams();
  const focusId = params.get("focus");
  const [flashId, setFlashId] = useState<string | null>(null);
  const [returnTo, setReturnTo] = useState<string | null>(null);

  useEffect(() => {
    if (!focusId || !ready) return;
    const from = params.get("from");
    const day = params.get("day");
    setParams(
      (next) => {
        next.delete("focus");
        next.delete("from");
        next.delete("day");
        return next;
      },
      { replace: true },
    );
    if (from === "today") setReturnTo(todayReportPath(day));
    if (!has(focusId)) return;
    onFound?.();
    setFlashId(focusId);
    window.setTimeout(() => {
      document.getElementById(`entry-${focusId}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
    window.setTimeout(() => setFlashId((current) => (current === focusId ? null : current)), 3200);
  }, [focusId, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  return { flashId, returnTo };
}
