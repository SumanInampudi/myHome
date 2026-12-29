import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { PALETTES, useTheme, type PaletteId } from "../theme";

export function ThemePicker() {
  const { palette, setPalette } = useTheme();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const current = PALETTES.find((option) => option.id === palette) ?? PALETTES[0];

  useLayoutEffect(() => {
    const menu = pop.current;
    if (!open || !menu || getComputedStyle(menu).position === "fixed") return;
    // Keep the menu on screen; overflow would widen the mobile viewport and cancel the reveal.
    const overflow = menu.getBoundingClientRect().right - (document.documentElement.clientWidth - 12);
    if (overflow > 0) menu.style.left = `${-overflow}px`;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function choose(next: PaletteId, origin: HTMLElement) {
    const apply = () => {
      setPalette(next);
      setOpen(false);
    };
    if (next === palette || !document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      apply();
      return;
    }
    const box = origin.getBoundingClientRect();
    const x = box.left + 24;
    const y = box.top + box.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const html = document.documentElement;
    html.classList.add("theme-revealing");
    const transition = document.startViewTransition(() => flushSync(apply));
    transition.ready
      .then(() =>
        html.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 520, easing: "cubic-bezier(0.4, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" },
        ),
      )
      .catch(() => undefined);
    void transition.finished.finally(() => html.classList.remove("theme-revealing"));
  }

  return (
    <div className="theme-menu" ref={root}>
      <button
        type="button"
        className="theme-menu-btn"
        aria-label={`Theme, ${current.name}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="theme-swatch-dots" aria-hidden="true">
          {current.swatch.map((color) => (
            <i key={color} style={{ background: color }} />
          ))}
        </span>
      </button>
      {open ? (
        <div ref={pop} className="theme-menu-pop" role="listbox" aria-label="Theme">
          {PALETTES.map((option) => {
            const selected = option.id === palette;
            return (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={selected}
                className={`theme-swatch${selected ? " on" : ""}`}
                onClick={(event) => choose(option.id, event.currentTarget)}
              >
                <span className="theme-swatch-dots" aria-hidden="true">
                  {option.swatch.map((color) => (
                    <i key={color} style={{ background: color }} />
                  ))}
                </span>
                <span>
                  <b>{option.name}</b>
                  <small>{option.note}</small>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
