import { Icon, type IconName } from "./Icon";

export function SheetActions({
  saving,
  onCancel,
  onClear,
  actionLabel,
  actionIcon,
}: {
  saving: boolean;
  onCancel: () => void;
  onClear?: () => void;
  actionLabel: string;
  actionIcon: IconName;
}) {
  const label = saving ? "Saving" : actionLabel;
  return (
    <div className="sheet-actions">
      {onClear ? (
        <button
          className="icon-btn sheet-icon sheet-clear"
          type="button"
          aria-label="Clear the form"
          title="Clear the form"
          disabled={saving}
          onClick={onClear}
        >
          <Icon name="refresh" />
        </button>
      ) : null}
      <button
        className="icon-btn sheet-icon sheet-cancel"
        type="button"
        aria-label="Cancel"
        title="Cancel"
        disabled={saving}
        onClick={onCancel}
      >
        <Icon name="x" />
      </button>
      <button
        className={saving ? "icon-btn sheet-icon sheet-save saving" : "icon-btn sheet-icon sheet-save"}
        type="submit"
        aria-label={label}
        title={label}
        disabled={saving}
      >
        <Icon name={saving ? "refresh" : actionIcon} />
      </button>
    </div>
  );
}
