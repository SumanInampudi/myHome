import { Icon } from "./Icon";

export function BrandLockup() {
  return (
    <span className="brand-lockup">
      <span className="pocket-mark" aria-hidden="true">
        <Icon name="pocket" />
      </span>
      <span>My Pocket</span>
    </span>
  );
}
