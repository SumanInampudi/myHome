import { useEffect } from "react";

/** Keeps --sticky-banner-h in sync so day headers can stick under the app banner. */
export function useStickyBannerOffset(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const banner = document.querySelector(".top-banner");
    if (!(banner instanceof HTMLElement)) return;

    function apply() {
      if (!(banner instanceof HTMLElement)) return;
      document.documentElement.style.setProperty("--sticky-banner-h", `${banner.offsetHeight}px`);
    }

    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(banner);
    window.addEventListener("resize", apply);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", apply);
      document.documentElement.style.removeProperty("--sticky-banner-h");
    };
  }, [active]);
}
