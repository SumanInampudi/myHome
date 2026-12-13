import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

/** Reads ?focus=<id>, clears it, and flashes that row once the entries are loaded. */
export function useFocusEntry(ready: boolean, has: (id: string) => boolean, onFound?: () => void): string | null {
  const [params, setParams] = useSearchParams();
  const focusId = params.get("focus");
  const [flashId, setFlashId] = useState<string | null>(null);

  useEffect(() => {
    if (!focusId || !ready) return;
    setParams(
      (next) => {
        next.delete("focus");
        return next;
      },
      { replace: true },
    );
    if (!has(focusId)) return;
    onFound?.();
    setFlashId(focusId);
    window.setTimeout(() => {
      document.getElementById(`entry-${focusId}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
    window.setTimeout(() => setFlashId((current) => (current === focusId ? null : current)), 3200);
  }, [focusId, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  return flashId;
}
