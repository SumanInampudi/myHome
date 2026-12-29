import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { isImageReceipt, receiptUrl, type ReceiptBook } from "../../receipts";
import type { Receipt } from "../../types";
import { Icon } from "../ui/Icon";

const SWIPE = 50;
const DISMISS = 110;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

let lastPressed: Element | null = null;
if (typeof document !== "undefined") {
  document.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target.closest("button") : null;
      if (target && !target.closest(".receipt-viewer")) lastPressed = target;
    },
    true,
  );
}

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Transform that places the full-screen image over the thumbnail it came from. */
function thumbTransform(img: HTMLImageElement, origin: Element | null): string | null {
  if (!origin?.isConnected) return null;
  const from = (origin.querySelector("img") ?? origin).getBoundingClientRect();
  const box = img.getBoundingClientRect();
  if (!from.width || !box.width || !img.naturalWidth) return null;
  const fit = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
  const shownW = img.naturalWidth * fit;
  const shownH = img.naturalHeight * fit;
  const scale = Math.max(from.width / shownW, from.height / shownH);
  const dx = from.left + from.width / 2 - (box.left + box.width / 2);
  const dy = from.top + from.height / 2 - (box.top + box.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${scale})`;
}

export function ReceiptViewer({
  book,
  entryId,
  receipts,
  start = 0,
  title,
  onClose,
}: {
  book: ReceiptBook;
  entryId: string;
  receipts: Receipt[];
  start?: number;
  title: string;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(() => Math.min(Math.max(start, 0), Math.max(receipts.length - 1, 0)));
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const count = receipts.length;
  const countRef = useRef(count);
  countRef.current = count;
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const originRef = useRef<Element | null>(null);
  const closing = useRef(false);
  const startRef = useRef(index);
  const indexRef = useRef(index);
  indexRef.current = index;
  const [dragY, setDragY] = useState(0);

  function close() {
    if (closing.current) return;
    closing.current = true;
    const root = rootRef.current;
    const img = imgRef.current;
    if (!root || reducedMotion()) {
      onCloseRef.current();
      return;
    }
    const current = img ? getComputedStyle(img).transform : "none";
    if (img) img.style.transform = "";
    const back = img && indexRef.current === startRef.current ? thumbTransform(img, originRef.current) : null;
    if (img) img.animate([{ transform: current === "none" ? "none" : current }, { transform: back ?? "translateY(40px) scale(0.9)" }], { duration: 220, easing: EASE, fill: "forwards" });
    root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: "ease-in", fill: "forwards" });
    window.setTimeout(() => onCloseRef.current(), 210);
  }
  const closeFn = useRef(close);
  closeFn.current = close;

  useLayoutEffect(() => {
    const focused = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    originRef.current = lastPressed?.isConnected ? lastPressed : focused;
    const root = rootRef.current;
    if (!root || reducedMotion()) return;
    const running = [root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" })];
    const img = imgRef.current;
    const zoom = () => {
      if (!img) return;
      const from = thumbTransform(img, originRef.current) ?? "scale(0.92)";
      running.push(img.animate([{ transform: from, opacity: 0.6 }, { transform: "none", opacity: 1 }], { duration: 300, easing: EASE }));
    };
    if (img?.complete && img.naturalWidth) zoom();
    else img?.addEventListener("load", zoom, { once: true });
    return () => {
      img?.removeEventListener("load", zoom);
      running.forEach((animation) => animation.cancel());
    };
  }, []);

  function step(by: number) {
    const total = countRef.current;
    if (total > 1) setIndex((value) => (value + by + total) % total);
  }

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });
    function onKey(event: KeyboardEvent) {
      // Keep sheets and the review deck underneath from reacting to the same keys.
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        closeFn.current();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        step(1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        step(-1);
      } else if (event.key === "Tab") {
        const items = [...(rootRef.current?.querySelectorAll<HTMLElement>("button, a[href]") ?? [])];
        if (!items.length) return;
        event.preventDefault();
        const at = items.indexOf(document.activeElement as HTMLElement);
        const next = at < 0 ? 0 : (at + (event.shiftKey ? -1 : 1) + items.length) % items.length;
        items[next].focus();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus({ preventScroll: true });
    };
  }, []);

  function onDown(event: PointerEvent<HTMLDivElement>) {
    event.stopPropagation();
    if (!event.isPrimary) {
      swipe.current = null;
      return;
    }
    swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
  }

  function onUp(event: PointerEvent<HTMLDivElement>) {
    event.stopPropagation();
    const from = swipe.current;
    swipe.current = null;
    if (!from || from.id !== event.pointerId) return;
    if ((window.visualViewport?.scale ?? 1) > 1.05) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (dy >= DISMISS && dy > Math.abs(dx) * 1.5) {
      close();
      return;
    }
    setDragY(0);
    if (Math.abs(dx) >= SWIPE && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  }

  function onMove(event: PointerEvent<HTMLDivElement>) {
    event.stopPropagation();
    const from = swipe.current;
    if (!from || from.id !== event.pointerId || event.pointerType === "mouse") return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    setDragY(dy > 12 && dy > Math.abs(dx) * 1.5 ? dy : 0);
  }

  const receipt = receipts[Math.min(index, count - 1)];
  if (!receipt) return null;
  const src = receiptUrl(book, entryId, receipt);

  return createPortal(
    <div
      ref={rootRef}
      className="receipt-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={`Receipt for ${title}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={(event) => {
        event.stopPropagation();
        swipe.current = null;
        setDragY(0);
      }}
      onClick={(event) => event.stopPropagation()}
    >
      <header className="receipt-viewer-bar">
        <span className="receipt-viewer-title">
          <strong>{title}</strong>
          {count > 1 ? (
            <small aria-live="polite">
              {index + 1} of {count}
            </small>
          ) : null}
        </span>
        <button ref={closeRef} type="button" className="receipt-viewer-close" aria-label="Close receipt" title="Close" onClick={close}>
          <Icon name="x" />
        </button>
      </header>
      <div className="receipt-viewer-body">
        {isImageReceipt(receipt) ? (
          <img ref={imgRef} key={receipt.id} src={src} style={dragY ? { transform: `translateY(${dragY}px) scale(${Math.max(0.8, 1 - dragY / 900)})` } : undefined} alt={`Receipt ${receipt.name} for ${title}`} draggable={false} />
        ) : (
          <div className="receipt-viewer-file">
            <Icon name="paperclip" />
            <span>{receipt.name}</span>
            <a href={src} target="_blank" rel="noreferrer">
              Open PDF
            </a>
          </div>
        )}
        {count > 1 ? (
          <>
            <button type="button" className="receipt-viewer-close receipt-viewer-nav prev" aria-label="Previous receipt" title="Previous" onClick={() => step(-1)}>
              <Icon name="prev" />
            </button>
            <button type="button" className="receipt-viewer-close receipt-viewer-nav next" aria-label="Next receipt" title="Next" onClick={() => step(1)}>
              <Icon name="next" />
            </button>
          </>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
