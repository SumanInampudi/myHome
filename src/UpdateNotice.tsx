import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./components/ui";

const CHECK_EVERY_MS = 30 * 60 * 1000;

function bundleOf(html: string): string | null {
  return /<script[^>]+type="module"[^>]+src="([^"]*\/assets\/[^"]+\.js)"/.exec(html)?.[1] ?? null;
}

/**
 * The home-screen app has no browser reload button, so tell people when a new version is deployed.
 * Each deploy changes the hashed bundle name in index.html; local dev has no bundle, so it never shows there.
 */
export function UpdateNotice() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const running = (document.querySelector('script[type="module"][src*="/assets/"]') as HTMLScriptElement | null)?.getAttribute("src");
    if (!running) return;
    let stopped = false;

    async function check() {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/", { cache: "no-store", headers: { accept: "text/html" } });
        const latest = res.ok ? bundleOf(await res.text()) : null;
        if (!stopped && latest && latest !== running) setReady(true);
      } catch {
        /* offline: try again later */
      }
    }

    const timer = window.setInterval(() => void check(), CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  if (!ready) return null;
  return createPortal(
    <div className="toast toast-top" role="status" aria-live="polite">
      <Icon name="refresh" />
      <span className="toast-text">New version of My Pocket</span>
      <button type="button" className="toast-action" onClick={() => window.location.reload()}>
        Reload
      </button>
    </div>,
    document.body,
  );
}
