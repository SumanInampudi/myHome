import type { IconName } from "./components/ui/Icon";

const RULES: { icon: IconName; keys: string[] }[] = [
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
