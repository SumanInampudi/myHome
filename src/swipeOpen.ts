let openId: string | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function swipeOpenId(): string | null {
  return openId;
}

export function setSwipeOpen(id: string | null) {
  if (openId === id) return;
  openId = id;
  emit();
}

export function subscribeSwipeOpen(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
