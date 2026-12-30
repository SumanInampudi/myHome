import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { errorMessage } from "../api";
import { useAuth } from "../auth";
import { enablePush, pushPromptAsked, pushReady, pushSupport, pushTurnedOff, rememberPushPrompt, takePushOffer, testPush, type PushSupport } from "../notifications";
import { getSettings, updateSettings } from "../settings";
import { Icon } from "./ui/Icon";

const SHOW_MS = 10_000;
const DONE_MS = 4_000;

const COPY: Record<Exclude<PushSupport, "unsupported">, [string, string]> = {
  ready: ["Notifications are off", "Get updates when someone else adds a transaction."],
  install: ["Turn on notifications", "Add My Pocket to your Home Screen from the Share menu, then open it from there."],
  blocked: ["Notifications are blocked", "Allow them for My Pocket in your phone or browser settings."],
};

type Shown = { kind: "offer"; support: Exclude<PushSupport, "unsupported"> } | { kind: "done"; text: string; ok: boolean };

/** After signing in, briefly offers to turn on notifications on this device. */
export function PushPrompt() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [shown, setShown] = useState<Shown | null>(null);
  const [busy, setBusy] = useState(false);
  const userId = user?.id;
  const inside = pathname.startsWith("/books");
  const onSettings = pathname.startsWith("/books/settings");
  const [waiting, setWaiting] = useState<Exclude<PushSupport, "unsupported"> | null>(null);

  useEffect(() => {
    if (!userId) {
      setShown(null);
      setWaiting(null);
      return;
    }
    if (!inside || !takePushOffer() || onSettings) return;
    const support = pushSupport();
    if (support === "unsupported") return;
    if (support !== "ready") {
      if (!pushPromptAsked()) setWaiting(support);
      return;
    }
    pushReady()
      .then(async (on) => {
        if (on) return;
        // This device already allowed notifications, so restore them instead of asking again.
        if (Notification.permission === "granted" && !pushTurnedOff()) {
          await new Promise((resolve) => window.setTimeout(resolve, 800));
          await pushReady().catch(() => false);
          return;
        }
        setWaiting(support);
      })
      .catch(() => undefined);
  }, [userId, inside, onSettings]);

  // Wait for any open sheet, such as the business picker, to close so the full 10 seconds are visible.
  useEffect(() => {
    if (!waiting) return;
    let stop = false;
    const timer = window.setInterval(() => {
      if (document.querySelector(".bottom-sheet-root, .phone-menu")) return;
      window.clearInterval(timer);
      void (async () => {
        if (waiting === "ready" && (await pushReady().catch(() => false))) {
          if (!stop) setWaiting(null);
          return;
        }
        if (stop) return;
        if (waiting !== "ready") rememberPushPrompt();
        setWaiting(null);
        setShown({ kind: "offer", support: waiting });
      })();
    }, 400);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [waiting]);

  useEffect(() => {
    if (onSettings) {
      setShown(null);
      setWaiting(null);
    }
  }, [onSettings]);

  useEffect(() => {
    if (shown?.kind !== "offer" || shown.support !== "ready") return;
    let stop = false;
    const hideIfOn = () => {
      void pushReady()
        .then((on) => {
          if (!stop && on) setShown(null);
        })
        .catch(() => undefined);
    };
    document.addEventListener("pointerdown", hideIfOn);
    return () => {
      stop = true;
      document.removeEventListener("pointerdown", hideIfOn);
    };
  }, [shown]);

  useEffect(() => {
    if (!shown || busy) return;
    const timer = window.setTimeout(() => {
      if (shown.kind === "offer" && shown.support !== "ready") rememberPushPrompt();
      setShown(null);
    }, shown.kind === "offer" ? SHOW_MS : DONE_MS);
    return () => window.clearTimeout(timer);
  }, [shown, busy]);

  async function turnOn() {
    setBusy(true);
    try {
      await enablePush();
      const current = getSettings();
      updateSettings({
        notifyReview: true,
        notifyReminder: true,
        notifyTransactions: true,
        notifyEdits: true,
        notifySignIns: true,
        hiddenAlerts: [],
        ...(current.summaryEvery === "off" ? { summaryEvery: "daily" } : {}),
      });
      try {
        await testPush();
        setShown({ kind: "done", text: "All notifications are on. You should see one now.", ok: true });
      } catch {
        setShown({ kind: "done", text: "All notifications are on for this device.", ok: true });
      }
    } catch (err) {
      setShown({ kind: "done", text: errorMessage(err, "Could not turn on notifications."), ok: false });
    } finally {
      setBusy(false);
    }
  }

  if (!shown || !userId) return null;
  return createPortal(
    <div className="toast push-prompt" role="status" aria-live="polite">
      {shown.kind === "offer" ? (
        <>
          <Icon name="bell" />
          <span className="push-prompt-copy">
            <b>{COPY[shown.support][0]}</b>
            <small>{COPY[shown.support][1]}</small>
          </span>
          {shown.support === "ready" ? (
            <button type="button" className="toast-action" onClick={() => void turnOn()} disabled={busy}>
              {busy ? "Turning on…" : "Turn on"}
            </button>
          ) : null}
          <button
            type="button"
            className="push-prompt-close"
            aria-label="Dismiss"
            onClick={() => {
              rememberPushPrompt();
              setShown(null);
            }}
          >
            <Icon name="x" />
          </button>
          {busy ? null : <span className="toast-timer" style={{ animationDuration: `${SHOW_MS}ms` }} />}
        </>
      ) : (
        <>
          <Icon name={shown.ok ? "check" : "bell"} />
          <span className="push-prompt-copy">{shown.text}</span>
        </>
      )}
    </div>,
    document.body,
  );
}
