import type { ReactNode } from "react";
import { Icon } from "./ui/Icon";

export function EmptyLeaf({ children }: { children: ReactNode }) {
  return (
    <span className="empty-leaf">
      <Icon name="leaf" />
      <span>{children}</span>
    </span>
  );
}
