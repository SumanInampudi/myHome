import type { CSSProperties } from "react";
import { categoryHue, categoryIcon } from "../categoryIcon";
import { paymentIcon } from "../paymentIcon";
import { Icon } from "./ui/Icon";

export function CategoryBadge({ name }: { name: string }) {
  return (
    <span className="cat-badge" style={{ "--cat-h": categoryHue(name) } as CSSProperties} aria-hidden="true">
      <Icon name={categoryIcon(name)} />
    </span>
  );
}

export function CategoryLabel({ name }: { name: string }) {
  return (
    <span className="named-label">
      <CategoryBadge name={name} />
      <span>{name}</span>
    </span>
  );
}

export function PaymentLabel({ name }: { name: string }) {
  const icon = paymentIcon(name);
  return (
    <span className="named-label">
      {icon ? <Icon name={icon} /> : null}
      <span>{name}</span>
    </span>
  );
}
