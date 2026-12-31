import { useSyncExternalStore } from "react";
import { useDesktop } from "./desktop/dock";
import { rememberSwipeHint, subscribeSwipeHint, swipeHintSeen } from "../swipeHint";

export function SwipeHint() {
  const desktop = useDesktop();
  const seen = useSyncExternalStore(subscribeSwipeHint, swipeHintSeen, () => true);
  if (desktop || seen) return null;
  return (
    <p className="swipe-hint" role="status">
      <span>Swipe a line for edit, lock, and the other actions.</span>
      <button type="button" onClick={() => rememberSwipeHint()}>
        Got it
      </button>
    </p>
  );
}
