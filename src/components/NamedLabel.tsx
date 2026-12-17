import { categoryIcon } from "../categoryIcon";
import { paymentIcon } from "../paymentIcon";
import { Icon } from "./ui/Icon";

export function CategoryLabel({ name }: { name: string }) {
  return (
    <span className="named-label">
      <Icon name={categoryIcon(name)} />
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
