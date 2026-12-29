import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import mark from "../brand/archive/logo-icon.svg";

type LoadLockApi = {
  beginLoad: (first?: boolean) => void;
  endLoad: (first?: boolean) => void;
};

const LoadLockContext = createContext<LoadLockApi>({
  beginLoad: () => {},
  endLoad: () => {},
});

export function useLoadLock() {
  return useContext(LoadLockContext);
}

export function LoadLockProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState(0);
  const [opening, setOpening] = useState(0);
  const beginLoad = useCallback((first?: boolean) => (first ? setOpening : setPending)((n) => n + 1), []);
  const endLoad = useCallback((first?: boolean) => (first ? setOpening : setPending)((n) => Math.max(0, n - 1)), []);
  const value = useMemo(() => ({ beginLoad, endLoad }), [beginLoad, endLoad]);
  const locked = pending > 0;

  useEffect(() => {
    if (!locked) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [locked]);

  return (
    <LoadLockContext.Provider value={value}>
      {children}
      {opening > 0 && !locked ? createPortal(<div className="load-bar" role="progressbar" aria-label="Loading" />, document.body) : null}
      {locked
        ? createPortal(
            <div className="load-lock" role="alertdialog" aria-modal="true" aria-busy="true" aria-live="polite">
              <div className="load-lock-card">
                <img className="load-lock-mark spin" src={mark} alt="" />
                <span>Refreshing…</span>
              </div>
            </div>,
            document.body,
          )
        : null}
    </LoadLockContext.Provider>
  );
}
