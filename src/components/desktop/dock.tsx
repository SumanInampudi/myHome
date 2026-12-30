import { createContext, useContext, useId, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { isDesktop, onLayoutChange } from "../../layout";
import { Icon } from "../ui/Icon";

/** True on screens wide enough for the desktop workspace. */
export function useDesktop(): boolean {
  return useSyncExternalStore(onLayoutChange, isDesktop);
}

export const DockContext = createContext<HTMLElement | null>(null);

export function useDock(): HTMLElement | null {
  return useContext(DockContext);
}

/** Shows content in the workspace's right-hand panel. */
export function DockPanel({
  title,
  lead,
  onClose,
  className,
  layer = "detail",
  children,
}: {
  title: ReactNode;
  lead?: ReactNode;
  onClose: () => void;
  className?: string;
  layer?: "detail" | "sheet";
  children: ReactNode;
}) {
  const dock = useDock();
  const titleId = useId();
  if (!dock) return null;
  return createPortal(
    <section className={["dock-panel", `dock-${layer}`, className].filter(Boolean).join(" ")} aria-labelledby={titleId}>
      <header className="bottom-sheet-head dock-head">
        <h2 id={titleId}>
          {lead}
          {title}
        </h2>
        <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={onClose}>
          <Icon name="x" />
        </button>
      </header>
      <div className="dock-body">{children}</div>
    </section>,
    dock,
  );
}

/** Moves inline details into the side panel when the desktop workspace is showing. */
export function MaybeDock({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  const dock = useDock();
  return dock ? (
    <DockPanel title={title} onClose={onClose}>
      {children}
    </DockPanel>
  ) : (
    <>{children}</>
  );
}
