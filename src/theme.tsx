import { getSettings, hasSettingsOwner, updateSettings, useSettings } from "./settings";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export const THEME_KEY = "mypocket-theme";

export const PALETTES = [
  { id: "flag", name: "Current", note: "Saffron, white, and green", swatch: ["#ff9933", "#ffffff", "#138808"] },
  { id: "daylight", name: "Daylight", note: "Light, for bright outdoors", swatch: ["#f4f7f2", "#1f7a3a", "#c2410c"] },
  { id: "harbor", name: "Harbor", note: "Navy night, cyan charge", swatch: ["#07111f", "#2fd4f2", "#f0b45a"] },
  { id: "ember", name: "Ember", note: "Warm black, amber light", swatch: ["#160e0b", "#ff9f1c", "#ff6b4a"] },
  { id: "orchid", name: "Orchid", note: "Plum night, lilac charge", swatch: ["#140816", "#e0a6ff", "#ff7aa2"] },
  { id: "glacier", name: "Glacier", note: "Ice blue on blue-black", swatch: ["#061018", "#7ee0ff", "#ff8d7a"] },
  { id: "brass", name: "Brass", note: "Espresso and gold", swatch: ["#120e08", "#f0c14a", "#e08a4f"] },
  { id: "signal", name: "Signal", note: "Black with electric lime", swatch: ["#0a0a0a", "#d4ff3f", "#ff5d73"] },
  { id: "reef", name: "Reef", note: "Deep sea, aqua and coral", swatch: ["#041614", "#1ef0c0", "#ff6f61"] },
  { id: "maroon", name: "Maroon", note: "Black with deep maroon", swatch: ["#0c0a0b", "#c8455e", "#e8a060"] },
  { id: "sapphire", name: "Sapphire", note: "Navy, royal blue and gold", swatch: ["#070b18", "#5b8cff", "#f0c060"] },
  { id: "graphite", name: "Graphite", note: "Charcoal and silver", swatch: ["#141516", "#e4e7ea", "#e07a72"] },
  { id: "peacock", name: "Peacock", note: "Peacock teal and saffron", swatch: ["#05121a", "#26b3c2", "#ff9933"] },
  { id: "rose", name: "Rosé", note: "Dusty rose and champagne", swatch: ["#161012", "#e8a0b0", "#e8cfa0"] },
  { id: "emerald", name: "Emerald", note: "Jewel green and gold", swatch: ["#06100c", "#2fd08f", "#e8c060"] },
] as const;

export type PaletteId = (typeof PALETTES)[number]["id"];

const PALETTE_IDS = new Set<string>(PALETTES.map((palette) => palette.id));

const LEGACY_PALETTES: Record<string, PaletteId> = {
  teal: "harbor",
  midnight: "glacier",
  copper: "brass",
  slate: "orchid",
  grove: "flag",
};

const THEME_COLORS: Record<PaletteId, string> = {
  flag: "#0f141c",
  daylight: "#f4f7f2",
  harbor: "#07111f",
  ember: "#160e0b",
  orchid: "#140816",
  glacier: "#061018",
  brass: "#120e08",
  signal: "#0a0a0a",
  reef: "#041614",
  maroon: "#0c0a0b",
  sapphire: "#070b18",
  graphite: "#141516",
  peacock: "#05121a",
  rose: "#161012",
  emerald: "#06100c",
};

export function readPalette(): PaletteId {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved && PALETTE_IDS.has(saved)) return saved as PaletteId;
    if (saved && LEGACY_PALETTES[saved]) return LEGACY_PALETTES[saved];
  } catch {
    /* private mode */
  }
  return "flag";
}

export function applyPalette(palette: PaletteId) {
  document.documentElement.dataset.theme = "dark";
  document.documentElement.dataset.palette = palette;
  document.documentElement.style.colorScheme = palette === "daylight" ? "light" : "dark";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_COLORS[palette]);
}

type ThemeContextValue = {
  palette: PaletteId;
  setPalette: (palette: PaletteId) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function remember(palette: PaletteId) {
  try {
    localStorage.setItem(THEME_KEY, palette);
  } catch {
    /* private mode */
  }
  applyPalette(palette);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [local, setLocal] = useState<PaletteId>(() => readPalette());
  const stored = useSettings().palette;
  const palette = PALETTE_IDS.has(stored) ? (stored as PaletteId) : local;

  useEffect(() => {
    if (PALETTE_IDS.has(stored)) {
      setLocal(stored as PaletteId);
      remember(stored as PaletteId);
    } else {
      applyPalette(palette);
    }
  }, [palette, stored]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      palette,
      setPalette(next) {
        setLocal(next);
        remember(next);
        if (hasSettingsOwner() && getSettings().palette !== next) updateSettings({ palette: next });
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
