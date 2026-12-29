import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

export function BottomSheet({
  open,
  title,
  onClose,
  children,
  dialog = false,
  closeOnEscape = true,
  wide = false,
  autoFocus = true,
  className,
  lead,
}: {
  open: boolean;
  title: string;
  lead?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  dialog?: boolean;
  closeOnEscape?: boolean;
  wide?: boolean;
  autoFocus?: boolean;
  className?: string;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && closeOnEscape) {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, closeOnEscape]);

  useEffect(() => {
    if (!open || !autoFocus) return;
    const root = panelRef.current;
    if (!root) return;
    const focusable = root.querySelector<HTMLElement>(
      'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])',
    );
    focusable?.focus({ preventScroll: true });
  }, [open, title, autoFocus]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className={["bottom-sheet-root", dialog ? "dialog" : "", className].filter(Boolean).join(" ")} role="presentation">
      <button type="button" className="bottom-sheet-backdrop" aria-label="Close" onClick={onClose} />
      <div
        ref={panelRef}
        className={["bottom-sheet", dialog ? "dialog" : "", wide ? "wide" : ""].filter(Boolean).join(" ")}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="bottom-sheet-handle" aria-hidden="true" />
        <header className="bottom-sheet-head">
          <h2 id={titleId}>{lead}{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>
        <div className="bottom-sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
