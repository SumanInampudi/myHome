import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

function motionOff() {
  return document.documentElement.dataset.motion === "off" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Sheets can be dragged down from the handle, title, or the top of the body. */
function useSheetDrag(open: boolean, onClose: () => void, panelRef: RefObject<HTMLDivElement | null>) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const found = panelRef.current;
    if (!open || !found) return;
    const panel = found;
    const body = panel.querySelector<HTMLElement>(".bottom-sheet-body");
    const backdrop = panel.parentElement?.querySelector<HTMLElement>(".bottom-sheet-backdrop") ?? null;
    let startY = 0;
    let startX = 0;
    let startedAt = 0;
    let dragging = false;
    let fromBody = false;
    let pointerId: number | null = null;

    function clearShift() {
      panel.style.transform = "";
      panel.style.transition = "";
      panel.classList.remove("sheet-dragging");
      if (backdrop) {
        backdrop.style.opacity = "";
        backdrop.style.transition = "";
      }
    }

    function shift(y: number) {
      panel.classList.add("sheet-dragging");
      panel.style.transition = "none";
      panel.style.transform = `translateY(${y}px)`;
      if (backdrop) {
        backdrop.style.transition = "none";
        backdrop.style.opacity = String(Math.max(0.12, 1 - y / 420));
      }
    }

    function snapBack() {
      if (motionOff()) {
        clearShift();
        return;
      }
      panel.classList.remove("sheet-dragging");
      panel.style.transition = "transform 0.2s ease";
      panel.style.transform = "";
      if (backdrop) {
        backdrop.style.transition = "opacity 0.2s ease";
        backdrop.style.opacity = "";
      }
      window.setTimeout(clearShift, 220);
    }

    function onDown(event: PointerEvent) {
      if (event.button !== 0 || pointerId !== null) return;
      const target = event.target as HTMLElement | null;
      if (!target || target.closest("button, a, input, select, textarea, label")) return;
      const onChrome = Boolean(target.closest(".bottom-sheet-handle, .bottom-sheet-head"));
      fromBody = Boolean(body && body.contains(target) && body.scrollTop <= 0);
      if (!onChrome && !fromBody) return;
      startY = event.clientY;
      startX = event.clientX;
      startedAt = performance.now();
      dragging = false;
      pointerId = event.pointerId;
    }

    function onMove(event: PointerEvent) {
      if (pointerId !== event.pointerId) return;
      const dy = event.clientY - startY;
      const dx = event.clientX - startX;
      if (!dragging) {
        if (dy < 8) return;
        if (Math.abs(dx) > dy) {
          pointerId = null;
          return;
        }
        if (fromBody && body && body.scrollTop > 0) {
          pointerId = null;
          return;
        }
        dragging = true;
        panel.setPointerCapture(event.pointerId);
      }
      event.preventDefault();
      shift(Math.max(0, dy));
    }

    function onUp(event: PointerEvent) {
      if (pointerId !== event.pointerId) return;
      const dy = Math.max(0, event.clientY - startY);
      const elapsed = Math.max(1, performance.now() - startedAt);
      const wasDragging = dragging;
      pointerId = null;
      dragging = false;
      if (!wasDragging) return;
      if (panel.hasPointerCapture(event.pointerId)) panel.releasePointerCapture(event.pointerId);
      if (dy > 88 || dy / elapsed > 0.55) {
        closeRef.current();
        snapBack();
        return;
      }
      snapBack();
    }

    function onCancel(event: PointerEvent) {
      if (pointerId !== event.pointerId) return;
      pointerId = null;
      if (dragging) snapBack();
      dragging = false;
    }

    panel.addEventListener("pointerdown", onDown);
    panel.addEventListener("pointermove", onMove);
    panel.addEventListener("pointerup", onUp);
    panel.addEventListener("pointercancel", onCancel);
    return () => {
      panel.removeEventListener("pointerdown", onDown);
      panel.removeEventListener("pointermove", onMove);
      panel.removeEventListener("pointerup", onUp);
      panel.removeEventListener("pointercancel", onCancel);
      clearShift();
    };
  }, [open, panelRef]);
}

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
  useSheetDrag(open, onClose, panelRef);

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
