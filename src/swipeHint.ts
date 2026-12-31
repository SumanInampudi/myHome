const KEY = "mypocket-swipe-hint";
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function swipeHintSeen(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function rememberSwipeHint() {
  if (swipeHintSeen()) return;
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    /* private mode */
  }
  emit();
}

export function subscribeSwipeHint(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
