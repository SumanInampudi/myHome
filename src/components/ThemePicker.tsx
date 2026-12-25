import { useEffect, useRef, useState } from "react";
import { PALETTES, useTheme } from "../theme";

export function ThemePicker() {
  const { palette, setPalette } = useTheme();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const current = PALETTES.find((option) => option.id === palette) ?? PALETTES[0];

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
        <div className="theme-menu-pop" role="listbox" aria-label="Theme">
          {PALETTES.map((option) => {
            const selected = option.id === palette;
            return (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={selected}
                className={`theme-swatch${selected ? " on" : ""}`}
                onClick={() => {
                  setPalette(option.id);
                  setOpen(false);
                }}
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
