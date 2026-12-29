import { useSyncExternalStore } from "react";
import { areAmountsHidden, onAmountsHidden } from "./format";

export function useAmountsHidden(): boolean {
  return useSyncExternalStore(onAmountsHidden, areAmountsHidden);
}
