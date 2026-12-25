import { useEffect, useRef, useState, type ReactNode } from "react";
import mark from "../brand/archive/logo-icon.svg";

const THRESHOLD = 56;

function nestedScrolled(target: EventTarget | null) {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== document.body) {
    const style = window.getComputedStyle(node);
    const scrollable = /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1;
    if (scrollable && node.scrollTop > 0) return true;
    node = node.parentElement;
  }
  return false;
}

function typing() {
  const el = document.activeElement;
  return el instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
}

export function PullRefresh({ children }: { children: ReactNode }) {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const startY = useRef(0);
  const pulling = useRef(false);
  const pullRef = useRef(0);

  useEffect(() => {
    if (!("ontouchstart" in window)) return;

    function onStart(event: TouchEvent) {
      if (busy || typing() || window.scrollY > 1 || nestedScrolled(event.target)) {
        pulling.current = false;
        return;
      }
      startY.current = event.touches[0].clientY;
      pulling.current = true;
    }

    function onMove(event: TouchEvent) {
      if (!pulling.current || busy) return;
      const dy = event.touches[0].clientY - startY.current;
      if (window.scrollY > 1 || dy <= 0) {
        if (pullRef.current) {
          pullRef.current = 0;
          setPull(0);
        }
        return;
      }
      if (dy > 8) event.preventDefault();
      const next = Math.min(88, dy * 0.42);
      pullRef.current = next;
      setPull(next);
    }

    function onEnd() {
      if (!pulling.current) return;
      pulling.current = false;
      if (pullRef.current >= THRESHOLD) {
        setBusy(true);
        pullRef.current = 48;
        setPull(48);
        window.location.reload();
        return;
      }
      pullRef.current = 0;
      setPull(0);
    }

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [busy]);

  useEffect(() => {
    if (pull > 0) document.documentElement.style.setProperty("--ptr", `${pull}px`);
    else document.documentElement.style.removeProperty("--ptr");
    return () => {
      document.documentElement.style.removeProperty("--ptr");
    };
  }, [pull]);

  const on = pull > 8 || busy;
  const armed = pull >= THRESHOLD || busy;

  return (
    <>
      <div className={on ? "ptr-hint on" : "ptr-hint"} aria-hidden="true">
        <img className={busy ? "ptr-mark spin" : "ptr-mark"} src={mark} alt="" />
        <span>{busy ? "Refreshing…" : armed ? "Release to refresh" : "Pull to refresh"}</span>
      </div>
      {children}
    </>
  );
}
