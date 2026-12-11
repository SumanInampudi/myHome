import { Icon } from "../ui/Icon";

export function RowActions({
  onEdit,
  needsReview,
  onReview,
}: {
  onEdit: () => void;
  needsReview: boolean;
  onReview: () => void;
}) {
  return (
    <div className="row-actions">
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
      <button className="icon-btn" type="button" aria-label="Edit" onClick={onEdit}>
        <Icon name="pencil" />
      </button>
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
