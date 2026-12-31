import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type LoadLockApi = {
  beginLoad: (first?: boolean) => void;
  endLoad: (first?: boolean) => void;
  busy: boolean;
};

const LoadLockContext = createContext<LoadLockApi>({
  beginLoad: () => {},
  endLoad: () => {},
  busy: false,
});

export function useLoadLock() {
  return useContext(LoadLockContext);
}

export function LoadLockProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState(0);
  const [opening, setOpening] = useState(0);
  const beginLoad = useCallback((first?: boolean) => (first ? setOpening : setPending)((n) => n + 1), []);
  const endLoad = useCallback((first?: boolean) => (first ? setOpening : setPending)((n) => Math.max(0, n - 1)), []);
  const busy = pending + opening > 0;
  const value = useMemo(() => ({ beginLoad, endLoad, busy }), [beginLoad, endLoad, busy]);

  return (
    <LoadLockContext.Provider value={value}>
      {children}
      {busy ? createPortal(<div className="load-bar" role="progressbar" aria-label="Loading" />, document.body) : null}
    </LoadLockContext.Provider>
  );
}
