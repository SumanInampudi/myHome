import type { IconName } from "./components/ui/Icon";

const RULES: { icon: IconName; keys: string[] }[] = [
  { icon: "grocery", keys: ["grocery", "groceries", "vegetable", "vegetables", "veggies", "fruit", "fruits", "milk", "kirana", "supermarket", "provisions"] },
  { icon: "medical", keys: ["medical", "medicine", "medicines", "health", "healthcare", "hospital", "doctor", "pharmacy", "clinic", "dental"] },
  { icon: "shopping", keys: ["shopping", "clothes", "clothing", "apparel", "shoes", "amazon", "fashion"] },
  { icon: "education", keys: ["education", "school", "college", "tuition", "books", "course", "courses", "fees school"] },
  { icon: "fun", keys: ["entertainment", "movie", "movies", "fun", "subscription", "subscriptions", "ott", "netflix", "games"] },
  { icon: "gift", keys: ["gift", "gifts", "donation", "donations", "charity", "festival", "festivals"] },
  { icon: "upi", keys: ["mobile", "phone", "recharge", "internet", "wifi", "broadband"] },
  { icon: "legal", keys: ["legal", "docs", "documents", "registration", "license", "licence"] },
  { icon: "labour", keys: ["labour", "labor", "wage", "wages", "worker", "workers", "manpower", "coolie", "mason", "helper"] },
  { icon: "food", keys: ["food", "meal", "lunch", "dinner", "breakfast", "snack", "snacks", "tea", "coffee", "canteen", "tiffin", "mess"] },
  { icon: "fuel", keys: ["fuel", "diesel", "petrol", "cng", "gas"] },
  { icon: "travel", keys: ["travel", "transport", "taxi", "auto", "bus", "cab", "toll", "parking", "fare"] },
  { icon: "power", keys: ["power", "electric", "electricity", "current", "eb bill", "eb"] },
  { icon: "rent", keys: ["rent", "lease", "room"] },
  { icon: "water", keys: ["water", "tanker"] },
  { icon: "sand", keys: ["sand", "soil", "aggregate", "gravel", "jelly", "msand", "m-sand"] },
  { icon: "material", keys: ["cement", "concrete", "brick", "bricks", "steel", "material", "materials", "hardware", "paint"] },
  { icon: "maintenance", keys: ["maintenance", "repair", "service", "servicing"] },
  { icon: "equipment", keys: ["equipment", "machine", "machinery", "tool", "tools", "generator"] },
  { icon: "insurance", keys: ["insurance", "policy"] },
  { icon: "supplies", keys: ["supplies", "supply", "stationery", "office", "consumable"] },
  { icon: "fee", keys: ["bank", "fees", "fee", "charges", "interest", "tax", "taxes", "gst", "emi", "loan"] },
];

function tokens(name: string): string[] {
  return name
    .trim()
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function categoryIcon(name: string): IconName {
  const key = name.trim().toLowerCase();
  const parts = tokens(name);
  for (const rule of RULES) {
    if (rule.keys.some((item) => key === item || parts.includes(item) || (item.includes(" ") && key.includes(item)))) {
      return rule.icon;
    }
  }
  return "tag";
}

const HUES: Partial<Record<IconName, number>> = {
  fuel: 28,
  food: 48,
  grocery: 110,
  medical: 350,
  shopping: 300,
  education: 215,
  fun: 275,
  gift: 335,
  upi: 185,
  legal: 265,
  power: 55,
  supplies: 175,
  travel: 225,
  rent: 320,
  fee: 0,
  labour: 15,
  water: 195,
  sand: 38,
  material: 10,
  maintenance: 290,
  equipment: 240,
  insurance: 160,
};

/** A steady hue for each expense type, so the same type always wears the same color. */
export function categoryHue(name: string): number {
  const known = HUES[categoryIcon(name)];
  if (known != null) return known;
  let hash = 0;
  for (const char of name.trim().toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}
