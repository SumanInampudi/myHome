import { useEffect, useRef, useState } from "react";
import { money } from "../format";

function reduceMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function CountMoney({ cents, fromZero = false, splitPaise = false }: { cents: number; fromZero?: boolean; splitPaise?: boolean }) {
  const [shown, setShown] = useState(fromZero ? 0 : cents);
  const fromRef = useRef(fromZero ? 0 : cents);

  useEffect(() => {
    if (reduceMotion() || fromRef.current === cents) {
      fromRef.current = cents;
      setShown(cents);
      return;
    }
    const from = fromRef.current;
    const start = performance.now();
    const duration = 680;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      const next = Math.round(from + (cents - from) * eased);
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
      else fromRef.current = cents;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [cents]);

  const text = money(shown);
  const dot = text.lastIndexOf(".");
  if (!splitPaise || dot < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, dot)}
      <small className="money-paise">{text.slice(dot)}</small>
    </>
  );
}
