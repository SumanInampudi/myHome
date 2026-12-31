import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from "react";
import { Icon, type IconName } from "./ui/Icon";
import { setSwipeOpen, subscribeSwipeOpen, swipeOpenId } from "../swipeOpen";
import { rememberSwipeHint } from "../swipeHint";
import "../swipeRow.css";

export type SwipeAction = {
  key: string;
  label: string;
  icon: IconName;
  tone: "receipt" | "ask" | "lock" | "flag" | "edit" | "pay" | "done" | "remove" | "pause" | "open" | "attach" | "repay" | "interest" | "emi" | "sale" | "archive" | "snooze" | "payout" | "rate";
  disabled?: boolean;
  title?: string;
  onSelect: () => void;
};

const ACTION_W = 72;
const SNAP = 48;

export function SwipeRow({
  id,
  enabled,
  start,
  end,
  children,
  className,
}: {
  id: string;
  enabled: boolean;
  start: SwipeAction[];
  end: SwipeAction[];
  children: ReactNode;
  className?: string;
}) {
  const openId = useSyncExternalStore(subscribeSwipeOpen, swipeOpenId, swipeOpenId);
  const startW = start.length * ACTION_W;
  const endW = end.length * ACTION_W;
  const opened = enabled && openId === id;
  const [dragX, setDragX] = useState<number | null>(null);
  const drag = useRef<{ x: number; y: number; base: number; axis: "none" | "x" | "y" } | null>(null);
  const dragXRef = useRef<number | null>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (!enabled && openId === id) setSwipeOpen(null);
  }, [enabled, id, openId]);

  useEffect(() => () => {
    if (swipeOpenId() === id) setSwipeOpen(null);
    openedSide.delete(id);
  }, [id]);

  useEffect(() => {
    if (!opened) setDragX(null);
  }, [opened]);

  if (!enabled) return <>{children}</>;

  const rest = opened ? (openId === id && dragX == null ? currentRest(id, startW, endW) : 0) : 0;
  const x = dragX ?? rest;

  function currentRest(rowId: string, left: number, right: number) {
    const side = openedSide.get(rowId);
    if (side === "start") return left;
    if (side === "end") return -right;
    return 0;
  }

  function settle(next: number) {
    if (next > SNAP && startW) {
      openedSide.set(id, "start");
      setSwipeOpen(id);
      rememberSwipeHint();
      setDragX(null);
      return;
    }
    if (next < -SNAP && endW) {
      openedSide.set(id, "end");
      setSwipeOpen(id);
      rememberSwipeHint();
      setDragX(null);
      return;
    }
    openedSide.delete(id);
    if (swipeOpenId() === id) setSwipeOpen(null);
    setDragX(null);
  }

  function onDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button) return;
    if ((event.target as HTMLElement).closest(".swipe-action")) return;
    moved.current = false;
    const side = openedSide.get(id);
    const base = openId === id && side === "start" ? startW : openId === id && side === "end" ? -endW : 0;
    drag.current = { x: event.clientX, y: event.clientY, base, axis: "none" };
  }

  function onMove(event: PointerEvent<HTMLDivElement>) {
    const from = drag.current;
    if (!from) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (from.axis === "none") {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      from.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (from.axis === "x") event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (from.axis !== "x") return;
    moved.current = true;
    const next = Math.max(-endW, Math.min(startW, from.base + dx));
    dragXRef.current = next;
    setDragX(next);
  }

  function onUp() {
    const from = drag.current;
    drag.current = null;
    if (!from) return;
    if (from.axis !== "x") {
      if (openId === id) {
        openedSide.delete(id);
        setSwipeOpen(null);
      }
      return;
    }
    const next = dragXRef.current ?? from.base;
    dragXRef.current = null;
    settle(next);
  }

  return (
    <div className={["swipe-row", className, opened ? "open" : "", dragX != null ? "dragging" : ""].filter(Boolean).join(" ")}>
      <div className="swipe-actions start" style={{ width: startW }} aria-hidden={!opened || openedSide.get(id) !== "start"}>
        {start.map((action) => (
          <ActionButton key={action.key} action={action} active={opened && openedSide.get(id) === "start"} />
        ))}
      </div>
      <div className="swipe-actions end" style={{ width: endW }} aria-hidden={!opened || openedSide.get(id) !== "end"}>
        {end.map((action) => (
          <ActionButton key={action.key} action={action} active={opened && openedSide.get(id) === "end"} />
        ))}
      </div>
      <div
        className="swipe-face"
        style={{ transform: `translateX(${x}px)` }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClickCapture={(event) => {
          if (!moved.current) return;
          event.preventDefault();
          event.stopPropagation();
          moved.current = false;
        }}
      >
        {children}
      </div>
    </div>
  );
}

const openedSide = new Map<string, "start" | "end">();

function ActionButton({ action, active }: { action: SwipeAction; active: boolean }) {
  return (
    <button
      type="button"
      className={`swipe-action ${action.tone}`}
      disabled={action.disabled}
      tabIndex={active ? 0 : -1}
      title={action.title ?? action.label}
      aria-label={action.label}
      onClick={() => {
        if (action.disabled) return;
        openedSide.clear();
        setSwipeOpen(null);
        action.onSelect();
      }}
    >
      <Icon name={action.icon} />
      <span>{action.label}</span>
    </button>
  );
}
