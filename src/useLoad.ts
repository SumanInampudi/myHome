import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "./api";

export function useLoad<T>(load: () => Promise<T>, watch: unknown = "") {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  loadRef.current = load;
  const ticket = useRef(0);

  const reload = useCallback(async () => {
    const current = ++ticket.current;
    setError("");
    try {
      const next = await loadRef.current();
      if (current !== ticket.current) return;
      setData(next);
    } catch (err) {
      if (current !== ticket.current) return;
      setError(err instanceof ApiError ? err.message : "Could not load this page.");
    } finally {
      if (current === ticket.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, watch]);

  return { data, error, loading, reload };
}
