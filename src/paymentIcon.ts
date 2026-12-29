import type { IconName } from "./components/ui/Icon";

export function paymentIcon(name: string): IconName | null {
  const key = name.trim().toLowerCase();
  if (!key || key === "not set") return null;
  if (key.includes("credit card")) return "card";
  if (key === "cash" || key.includes("cash")) return "cash";
  if (key === "upi" || key.includes("upi") || key.includes("gpay") || key.includes("phonepe") || key.includes("paytm")) return "upi";
  if (key.includes("bank") || key.includes("transfer") || key.includes("neft") || key.includes("imps") || key.includes("rtgs")) return "bank";
  return null;
}
