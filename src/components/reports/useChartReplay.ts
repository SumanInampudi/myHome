import { useEffect, useRef } from "react";

/** Replays the chart grow-in animations inside a report whenever `key` changes. */
export function useChartReplay(key: string) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef(key);
  useEffect(() => {
    if (last.current === key) return;
    last.current = key;
    const root = ref.current;
    if (!root) return;
    for (const node of root.querySelectorAll<HTMLElement | SVGElement>(".bar-track i, .weekday-track i, .spend-line-path")) {
      for (const animation of node.getAnimations()) {
        animation.cancel();
        animation.play();
      }
    }
  }, [key]);
  return ref;
}
