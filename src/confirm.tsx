import { useEffect, useState } from "react";
import { BottomSheet, Button } from "./components/ui";

export type ConfirmOptions = {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** Red button, for steps that cannot be undone. */
  danger?: boolean;
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

let show: ((pending: Pending) => void) | null = null;

/** My Pocket's own "Are you sure?" dialog. Resolves true when the person confirms. */
export function askConfirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (!show) {
      resolve(window.confirm(options.message));
      return;
    }
    show({ ...options, resolve });
  });
}

export function ConfirmHost() {
  const [pending, setPending] = useState<Pending | null>(null);

  useEffect(() => {
    show = (next) =>
      setPending((current) => {
        current?.resolve(false);
        return next;
      });
    return () => {
      show = null;
    };
  }, []);

  function answer(ok: boolean) {
    pending?.resolve(ok);
    setPending(null);
  }

  useEffect(() => {
    if (!pending) return;
    document.querySelector<HTMLButtonElement>(".confirm-sheet .confirm-go")?.focus({ preventScroll: true });
    // Capture Escape here so a sheet open underneath does not close too.
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      pending?.resolve(false);
      setPending(null);
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pending]);

  return (
    <BottomSheet open={pending !== null} title={pending?.title ?? ""} onClose={() => answer(false)} dialog closeOnEscape={false} autoFocus={false} className="confirm-sheet">
      <p className="confirm-message">{pending?.message}</p>
      <div className="form-actions confirm-actions">
        <Button onClick={() => answer(false)}>{pending?.cancelLabel ?? "Cancel"}</Button>
        <Button className="confirm-go" tone={pending?.danger ? "danger" : "primary"} onClick={() => answer(true)}>
          {pending?.confirmLabel}
        </Button>
      </div>
    </BottomSheet>
  );
}
