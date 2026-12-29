import { useSyncExternalStore } from "react";
import { areAmountsHidden, onAmountsHidden, showsPaise } from "./format";

export function useAmountsHidden(): boolean {
  return useSyncExternalStore(onAmountsHidden, areAmountsHidden);
}

/** Rerenders the caller whenever the way amounts are shown changes. */
export function useAmountDisplay(): void {
  useSyncExternalStore(onAmountsHidden, () => `${areAmountsHidden()}${showsPaise()}`);
}
