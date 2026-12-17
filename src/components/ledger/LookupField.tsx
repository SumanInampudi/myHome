import { useState } from "react";
import { errorMessage } from "../../api";
import { Button } from "../ui";
import { Icon, type IconName } from "../ui/Icon";

export const LOOKUP_NEW = "__lookup_new__";

type Option = { id: string; name: string };

export function LookupField({
  label,
  required,
  options,
  value,
  onChange,
  onCreate,
  namePlaceholder,
  createNoun,
  ariaLabel,
  className,
  iconOf,
}: {
  label: string;
  required?: boolean;
  options: Option[];
  value: string;
  onChange: (id: string) => void;
  onCreate: (name: string) => Promise<{ id: string; name: string }>;
  namePlaceholder?: string;
  createNoun?: string;
  ariaLabel?: string;
  className?: string;
  iconOf?: (name: string) => IconName | null;
}) {
  const fieldClass = ["exp-field", className].filter(Boolean).join(" ");
  const [draft, setDraft] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<Option | null>(null);
  const noun = createNoun ?? label.toLowerCase();
  const merged = created && !options.some((option) => option.id === created.id) ? [...options, created] : options;
  const sorted = [...merged].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  const selected = sorted.find((option) => option.id === value);
  const selectedIcon = selected && iconOf ? iconOf(selected.name) : null;

  function cancelDraft() {
    setDraft(false);
    setName("");
    setError("");
  }

  async function submitDraft() {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError(`Enter a ${noun} name (at least 2 characters).`);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const next = await onCreate(trimmed);
      setCreated(next);
      onChange(next.id);
      cancelDraft();
    } catch (err) {
      setError(errorMessage(err, `Could not add that ${noun}.`));
    } finally {
      setSaving(false);
    }
  }

  if (draft) {
    return (
      <div className={[fieldClass, "lookup-field"].filter(Boolean).join(" ")}>
        <span>
          {label}
          {required ? <i aria-hidden="true"> *</i> : null}
        </span>
        <div className="lookup-inline">
          <input
            autoFocus
            aria-label={`New ${noun} name`}
            placeholder={namePlaceholder ?? `New ${noun}`}
            maxLength={80}
            value={name}
            disabled={saving}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.stopPropagation();
                void submitDraft();
              }
            }}
          />
          <Button
            size="small"
            tone="primary"
            type="button"
            disabled={saving}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void submitDraft();
            }}
          >
            {saving ? "…" : "Add"}
          </Button>
          <button
            className="text-btn"
            type="button"
            disabled={saving}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              cancelDraft();
            }}
          >
            Cancel
          </button>
          {error ? <p className="lookup-inline-error">{error}</p> : null}
        </div>
      </div>
    );
  }

  return (
    <label className={fieldClass}>
      <span>
        {label}
        {required ? <i aria-hidden="true"> *</i> : null}
      </span>
      <div className="lookup-select">
        {selectedIcon ? <Icon name={selectedIcon} /> : null}
        <select
          required={required}
          aria-label={ariaLabel ?? label}
          value={value}
          onChange={(event) => {
            if (event.target.value === LOOKUP_NEW) {
              setDraft(true);
              return;
            }
            onChange(event.target.value);
          }}
        >
          <option value="">Choose</option>
          <option value={LOOKUP_NEW}>+ New {noun}…</option>
          {sorted.length > 0 ? (
            <option disabled value="__lookup_sep__">
              ─────────
            </option>
          ) : null}
          {sorted.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
      </div>
    </label>
  );
}
