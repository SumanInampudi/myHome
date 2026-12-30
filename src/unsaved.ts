import { useEffect, useRef } from "react";
import { askConfirm } from "./confirm";

const forms = new Map<symbol, () => boolean>();

/** True when any open form has changes that have not been saved. */
export function hasUnsaved(): boolean {
  for (const dirty of forms.values()) if (dirty()) return true;
  return false;
}

export function askDiscard(): Promise<boolean> {
  return askConfirm({
    title: "Discard?",
    message: "What you entered will not be saved.",
    confirmLabel: "Discard",
    cancelLabel: "Keep editing",
    danger: true,
  });
}

/** Closes a form, asking first when it has unsaved changes. */
export async function closeForm(dirty: boolean, close: () => void): Promise<void> {
  if (dirty && !(await askDiscard())) return;
  close();
}

/** Registers an open form so leaving the page can ask before the changes are lost. */
export function useUnsaved(active: boolean, dirty: () => boolean): void {
  const key = useRef(Symbol("form"));
  const latest = useRef(dirty);
  latest.current = dirty;
  useEffect(() => {
    if (!active) return;
    const id = key.current;
    forms.set(id, () => latest.current());
    return () => {
      forms.delete(id);
    };
  }, [active]);
}

/** Marks the form dirty when its values differ from how it looked when it opened. */
export function useFormGuard(active: boolean, value: unknown): boolean {
  const start = useRef("");
  const was = useRef(false);
  const now = JSON.stringify(value);
  if (active && !was.current) start.current = now;
  was.current = active;
  const dirty = active && now !== start.current;
  useUnsaved(dirty, () => true);
  return dirty;
}
