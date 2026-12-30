import { maskAmounts } from "../format";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { api, errorMessage } from "../api";
import { Icon } from "./ui";

const OFFER_MS = 10_000;
const NOTICE_MS = 4_000;

type Offer = { key: number; path: string; label: string; extra?: { label: string; onClick: () => void } };

/** "Saved · Undo" for a few seconds after adding an entry. `onUndone` refreshes the page once it is gone. */
export function useUndo(onUndone: () => void | Promise<void>): { offerUndo: (path: string, label: string, extra?: Offer["extra"]) => void; undoToast: ReactNode } {
  const [offer, setOffer] = useState<Offer | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const done = useRef(onUndone);
  done.current = onUndone;

  useEffect(() => {
    if (!offer || busy) return;
    const timer = window.setTimeout(() => setOffer(null), OFFER_MS);
    return () => window.clearTimeout(timer);
  }, [offer, busy]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function undo() {
    if (!offer) return;
    setBusy(true);
    try {
      await api(offer.path, { method: "POST", body: "{}" });
      setNotice(`Removed ${offer.label}`);
      setOffer(null);
      await done.current();
    } catch (err) {
      setNotice(errorMessage(err, "Could not undo that."));
      setOffer(null);
    } finally {
      setBusy(false);
    }
  }

  const undoToast =
    offer || notice
      ? createPortal(
          <div className="toast" role="status" aria-live="polite">
            {offer ? (
              <>
                <Icon name="check" />
                <span className="toast-text">Saved {maskAmounts(offer.label)}</span>
                {offer.extra && !busy ? (
                  <button type="button" className="toast-action" onClick={offer.extra.onClick}>
                    {offer.extra.label}
                  </button>
                ) : null}
                <button type="button" className="toast-action" onClick={() => void undo()} disabled={busy}>
                  {busy ? "Undoing…" : "Undo"}
                </button>
                {busy ? null : <span key={offer.key} className="toast-timer" style={{ animationDuration: `${OFFER_MS}ms` }} />}
              </>
            ) : (
              <span className="toast-text">{maskAmounts(notice)}</span>
            )}
          </div>,
          document.body,
        )
      : null;

  return {
    offerUndo: (path, label, extra) => {
      setNotice("");
      setOffer({ key: Date.now(), path, label, extra });
    },
    undoToast,
  };
}
