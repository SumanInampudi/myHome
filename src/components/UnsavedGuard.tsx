import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { askDiscard, hasUnsaved } from "../unsaved";

function here() {
  return window.location.pathname + window.location.search + window.location.hash;
}

/** Asks before a page with an unsaved form is left. */
export function UnsavedGuard() {
  const navigate = useNavigate();
  const location = useLocation();
  const stay = useRef(here());
  const asking = useRef(false);
  stay.current = location.pathname + location.search + location.hash;

  useEffect(() => {
    const before = (event: BeforeUnloadEvent) => {
      if (!hasUnsaved()) return;
      event.preventDefault();
      event.returnValue = "";
    };

    const click = (event: MouseEvent) => {
      if (!hasUnsaved() || asking.current || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as HTMLElement | null)?.closest("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const next = url.pathname + url.search + url.hash;
      if (next === stay.current) return;
      event.preventDefault();
      event.stopPropagation();
      asking.current = true;
      void askDiscard().then((ok) => {
        asking.current = false;
        if (ok) navigate(next);
      });
    };

    const pop = (event: PopStateEvent) => {
      if (!hasUnsaved() || asking.current) {
        stay.current = here();
        return;
      }
      const next = here();
      if (next === stay.current) return;
      event.stopImmediatePropagation();
      window.history.pushState(window.history.state, "", stay.current);
      asking.current = true;
      void askDiscard().then((ok) => {
        asking.current = false;
        if (!ok) return;
        navigate(next);
      });
    };

    window.addEventListener("beforeunload", before);
    document.addEventListener("click", click, true);
    window.addEventListener("popstate", pop, true);
    return () => {
      window.removeEventListener("beforeunload", before);
      document.removeEventListener("click", click, true);
      window.removeEventListener("popstate", pop, true);
    };
  }, [navigate]);

  return null;
}
