import { useEffect, useRef, useState } from "react";
import { money } from "../format";

function reduceMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function CountMoney({ cents, fromZero = false }: { cents: number; fromZero?: boolean }) {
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

  return <>{money(shown)}</>;
}
