import type { SwipeAction } from "./components/SwipeRow";
import type { IconName } from "./components/ui/Icon";

export function swipeBtn(
  key: string,
  label: string,
  icon: IconName,
  tone: SwipeAction["tone"],
  onSelect: () => void,
  opts?: { disabled?: boolean; title?: string },
): SwipeAction {
  return {
    key,
    label,
    icon,
    tone,
    disabled: opts?.disabled,
    title: opts?.title ?? label,
    onSelect,
  };
}
