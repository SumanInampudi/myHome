import type { ReactNode } from "react";

const files = import.meta.glob<string>("./assets/banks/*.webp", { eager: true, query: "?no-inline", import: "default" });

/** Checked in order, so longer names win over the shorter ones inside them. */
const BANKS: [string, string[]][] = [
  ["sbi", ["sbi", "state bank", "state bank of india"]],
  ["cub", ["cub", "city union", "city union bank"]],
  ["union", ["union bank", "union bank of india", "ubi"]],
  ["iob", ["iob", "indian overseas", "indian overseas bank"]],
  ["sib", ["sib", "south indian", "south indian bank"]],
  ["indian", ["indian bank"]],
  ["boi", ["boi", "bank of india"]],
  ["hdfc", ["hdfc"]],
  ["icici", ["icici"]],
  ["axis", ["axis"]],
  ["kotak", ["kotak"]],
  ["pnb", ["pnb", "punjab national", "punjab national bank"]],
  ["bob", ["bob", "baroda", "bank of baroda"]],
  ["canara", ["canara"]],
  ["idfc", ["idfc"]],
  ["yes", ["yes bank"]],
  ["indusind", ["indusind", "indus ind"]],
  ["federal", ["federal"]],
  ["idbi", ["idbi"]],
  ["au", ["au bank", "au small", "au small finance bank", "ausfb"]],
  ["bom", ["bom", "bank of maharashtra", "mahabank"]],
  ["karnataka", ["karnataka bank"]],
  ["rbl", ["rbl"]],
  ["bandhan", ["bandhan"]],
  ["kvb", ["kvb", "karur vysya", "karur vysya bank"]],
  ["psb", ["psb", "punjab sind", "punjab and sind", "punjab sind bank"]],
  ["hsbc", ["hsbc"]],
  ["sc", ["standard chartered", "stanchart", "scb"]],
  ["citi", ["citi", "citibank"]],
  ["dcb", ["dcb"]],
  ["jk", ["jk bank", "j k bank", "j and k bank", "jammu kashmir", "jammu and kashmir bank"]],
  ["airtel", ["airtel"]],
  ["equitas", ["equitas"]],
  ["andhra", ["andhra bank"]],
  ["ippb", ["ippb", "india post", "india post payments bank"]],
  ["slice", ["slice"]],
];

export function bankLogo(name: string): string | null {
  const words = ` ${name.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim()} `;
  for (const [key, aliases] of BANKS) {
    if (aliases.some((alias) => words.includes(` ${alias} `))) return files[`./assets/banks/${key}.webp`] ?? null;
  }
  return null;
}

/** The bank's logo when the account name matches a known bank, otherwise the fallback. */
export function BankLogo({ name, fallback = null }: { name: string; fallback?: ReactNode }) {
  const src = bankLogo(name);
  return src ? <img className="bank-logo" src={src} alt="" width={20} height={20} decoding="async" /> : <>{fallback}</>;
}

/** Shows the chosen bank's logo inside a dropdown. */
export function BankPick({ name, children }: { name?: string | null; children: ReactNode }) {
  const src = name ? bankLogo(name) : null;
  return (
    <div className={src ? "bank-pick has-logo" : "bank-pick"}>
      {src ? <img className="bank-logo" src={src} alt="" width={20} height={20} decoding="async" /> : null}
      {children}
    </div>
  );
}
