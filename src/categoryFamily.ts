export type CategoryFamily = "fuel" | "site" | "people" | "bank" | "transport" | "other";

const rules: { family: CategoryFamily; words: string[] }[] = [
  { family: "fuel", words: ["fuel", "petrol", "diesel", "power", "electric", "charging", "charge point"] },
  { family: "transport", words: ["transport", "bus", "train", "cab", "auto", "toll", "fare", "ticket"] },
  { family: "people", words: ["food", "driver", "wage", "salary", "labour", "labor", "beta", "staff", "meal", "tea", "lunch", "breakfast"] },
  { family: "bank", words: ["bank", "fee", "interest", "charge", "gst", "tax"] },
  { family: "site", words: ["sand", "pipe", "cement", "material", "xerox", "rent", "lease", "visit", "site", "soil", "stone", "paint", "labour camp"] },
];

/** Soft family for expense type pills — greens and greys only. */
export function categoryFamily(name: string): CategoryFamily {
  const text = name.toLowerCase();
  for (const rule of rules) {
    if (rule.words.some((word) => text.includes(word))) return rule.family;
  }
  return "other";
}
