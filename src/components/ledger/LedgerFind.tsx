import { useState, type ReactNode } from "react";
import { Button, Icon } from "../ui";

export function LedgerFind({
  active,
  onClear,
  children,
}: {
  active: boolean;
  onClear: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(active);

  return (
    <div className={open || active ? "ledger-find open" : "ledger-find"}>
      <div className="find-bar">
        <Button pressed={open || active} onClick={() => setOpen((value) => !value)}>
          <Icon name="search" /> Find{active ? " · on" : ""}
        </Button>
        {active ? (
          <button className="text-btn" type="button" onClick={onClear}>
            Clear
          </button>
        ) : null}
      </div>
      {open || active ? <div className="ledger-filters">{children}</div> : null}
    </div>
  );
}
