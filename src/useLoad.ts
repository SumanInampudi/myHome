import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "./api";
import { useAmountsHidden } from "./hideAmounts";
import { useLoadLock } from "./loadLock";

export function useLoad<T>(load: () => Promise<T>, watch: unknown = "") {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  loadRef.current = load;
  const ticket = useRef(0);
  const { beginLoad, endLoad } = useLoadLock();
  // Every page that loads books re-renders when amounts are hidden or shown.
  useAmountsHidden();
  const hasData = useRef(false);

  const reload = useCallback(async (opts?: { silent?: boolean }) => {
    const current = ++ticket.current;
    const silent = Boolean(opts?.silent);
    const first = !hasData.current;
    setError("");
    if (!silent) {
      setLoading(true);
      beginLoad(first);
    }
    try {
      const next = await loadRef.current();
      if (current !== ticket.current) return;
      hasData.current = true;
      setData(next);
    } catch (err) {
      if (current !== ticket.current) return;
      setError(errorMessage(err, "Could not load this page."));
    } finally {
      if (!silent) endLoad(first);
      if (current === ticket.current) setLoading(false);
    }
  }, [beginLoad, endLoad]);

  useEffect(() => {
    void reload();
  }, [reload, watch]);

  return { data, error, loading, reload };
}
