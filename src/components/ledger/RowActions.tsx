import { Icon } from "../ui/Icon";

export function LockControl({ locked, onLock, pop }: { locked?: boolean; onLock?: () => void; pop?: boolean }) {
  if (locked) {
    return (
      <span
        className={pop ? "icon-btn lock-locked lock-pop" : "icon-btn lock-locked"}
        title="Locked"
        aria-label="Locked"
      >
        <Icon name="lock" />
      </span>
    );
  }
  if (!onLock) return null;
  return (
    <button className="icon-btn lock-open" type="button" aria-label="Lock" title="Lock" onClick={onLock}>
      <Icon name="unlock" />
    </button>
  );
}

export function RowActions({
  onEdit,
  needsReview,
  onReview,
  locked,
  onLock,
  pop,
}: {
  onEdit: () => void;
  needsReview: boolean;
  onReview: () => void;
  locked?: boolean;
  onLock?: () => void;
  pop?: boolean;
}) {
  return (
    <div className="row-actions">
      <LockControl locked={locked} onLock={onLock} pop={pop} />
      <button
        className={needsReview ? "icon-btn flagged" : "icon-btn"}
        type="button"
        aria-pressed={needsReview}
        aria-label={needsReview ? "Open review notes" : "Flag for review"}
        title={needsReview ? "Review notes" : "Flag for review"}
        onClick={onReview}
      >
        <Icon name="flag" />
      </button>
      {locked ? null : (
        <button className="icon-btn" type="button" aria-label="Edit" onClick={onEdit}>
          <Icon name="pencil" />
        </button>
      )}
    </div>
  );
}

export function EditActions({ saving, onCancel }: { saving: boolean; onCancel: () => void }) {
  return (
    <div className="row-actions">
      <button className="icon-btn save" type="submit" aria-label={saving ? "Saving" : "Save"} disabled={saving}>
        <Icon name="check" />
      </button>
      <button className="icon-btn" type="button" aria-label="Cancel" onClick={onCancel}>
        <Icon name="x" />
      </button>
    </div>
  );
}
