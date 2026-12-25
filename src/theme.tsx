import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export const THEME_KEY = "mypocket-theme";

export const PALETTES = [
  { id: "flag", name: "Current", note: "Saffron, white, and green", swatch: ["#ff9933", "#ffffff", "#138808"] },
  { id: "teal", name: "Ink and teal", note: "Teal in, sand out", swatch: ["#0e1416", "#3ecfbf", "#e0b15a"] },
  { id: "midnight", name: "Midnight", note: "Ice blue in, amber out", swatch: ["#10141c", "#7eb6ff", "#f0b45a"] },
  { id: "copper", name: "Copper", note: "Sage in, copper out", swatch: ["#141210", "#8fbf9a", "#d4896a"] },
  { id: "slate", name: "Slate", note: "Periwinkle in, coral out", swatch: ["#12151c", "#8ea2ff", "#f08a7a"] },
  { id: "grove", name: "Grove", note: "Leaf in, clay out", swatch: ["#101612", "#6dbe7a", "#d08a62"] },
] as const;

export type PaletteId = (typeof PALETTES)[number]["id"];

const PALETTE_IDS = new Set<string>(PALETTES.map((palette) => palette.id));

const THEME_COLORS: Record<PaletteId, string> = {
  flag: "#0f141c",
  teal: "#0e1416",
  midnight: "#10141c",
  copper: "#141210",
  slate: "#12151c",
  grove: "#101612",
};

export function readPalette(): PaletteId {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved && PALETTE_IDS.has(saved)) return saved as PaletteId;
  } catch {
    /* private mode */
  }
  return "flag";
}

export function applyPalette(palette: PaletteId) {
  document.documentElement.dataset.theme = "dark";
  document.documentElement.dataset.palette = palette;
  document.documentElement.style.colorScheme = "dark";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_COLORS[palette]);
}

type ThemeContextValue = {
  palette: PaletteId;
  setPalette: (palette: PaletteId) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [palette, setPaletteState] = useState<PaletteId>(() => readPalette());

  useEffect(() => {
    applyPalette(palette);
  }, [palette]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      palette,
      setPalette(next) {
        setPaletteState(next);
        try {
          localStorage.setItem(THEME_KEY, next);
        } catch {
          /* private mode */
        }
        applyPalette(next);
      },
    }),
    [palette],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("Theme missing");
  return value;
}
