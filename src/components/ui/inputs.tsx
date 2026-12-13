import {
  forwardRef,
  memo,
  useEffect,
  useState,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import {
  caretFromMoneyIndex,
  formatDate,
  formatIndianMoneyInput,
  moneyCaretIndex,
  parseIndianDate,
  rupeesInWordsFromInput,
  sanitizeMoneyInput,
} from "../../format";
import { Field } from "./Field";
import { Icon } from "./Icon";

export const TextInput = memo(function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} />;
});

export const SelectInput = memo(function SelectInput(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} />;
});

export const TextArea = memo(function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} />;
});

/** Amount entry with Indian commas and live rupees-in-words. `value`/`onChange` stay clean (no commas). */
export const RupeeInput = forwardRef<
  HTMLInputElement,
  {
    value: string;
    onChange: (value: string) => void;
    className?: string;
    required?: boolean;
    placeholder?: string;
    "aria-label"?: string;
  }
>(function RupeeInput(
  { value, onChange, className = "money", required = false, placeholder = "0.00", "aria-label": ariaLabel = "Amount in rupees" },
  ref,
) {
  const display = formatIndianMoneyInput(value);
  const words = rupeesInWordsFromInput(value);

  return (
    <div className="rupee-in">
      <input
        ref={ref}
        className={className}
        inputMode="decimal"
        required={required}
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={display}
        onChange={(event) => {
          const input = event.target;
          const caret = moneyCaretIndex(input.value, input.selectionStart);
          const next = sanitizeMoneyInput(input.value);
          onChange(next);
          requestAnimationFrame(() => {
            const formatted = formatIndianMoneyInput(next);
            const pos = caretFromMoneyIndex(formatted, caret);
            input.setSelectionRange(pos, pos);
          });
        }}
      />
      {words ? (
        <span className="rupee-words" aria-live="polite">
          {words}
        </span>
      ) : null}
    </div>
  );
});

export const MoneyField = memo(function MoneyField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label="Amount (INR)">
      <RupeeInput required value={value} onChange={onChange} className="" />
    </Field>
  );
});

export const IndianDateInput = memo(function IndianDateInput({
  value,
  onChange,
  label,
  required = false,
}: {
  value: string;
  onChange: (iso: string) => void;
  label: string;
  required?: boolean;
}) {
  const [text, setText] = useState(() => (value ? formatDate(value) : ""));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(value ? formatDate(value) : "");
  }, [focused, value]);

  function apply(next: string, input: HTMLInputElement) {
    setText(next);
    if (next.trim() === "") {
      input.setCustomValidity("");
      onChange("");
      return;
    }
    const iso = parseIndianDate(next);
    if (!iso) {
      input.setCustomValidity("Use a real date as dd/mm/yyyy.");
      return;
    }
    input.setCustomValidity("");
    onChange(iso);
  }

  return (
    <span className="in-date">
      <input
        type="text"
        inputMode="numeric"
        placeholder="dd/mm/yyyy"
        aria-label={label}
        required={required}
        maxLength={10}
        value={text}
        onFocus={() => setFocused(true)}
        onBlur={(event) => {
          setFocused(false);
          const iso = parseIndianDate(event.target.value);
          if (iso) {
            event.target.setCustomValidity("");
            setText(formatDate(iso));
          } else if (value) {
            event.target.setCustomValidity("");
            setText(formatDate(value));
          }
        }}
        onChange={(event) => apply(event.target.value, event.target)}
      />
      <Icon name="calendar" />
      <input
        className="in-date-native"
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </span>
  );
});

export const DateField = memo(function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      <IndianDateInput required label={label} value={value} onChange={onChange} />
    </Field>
  );
});

export const NoteField = memo(function NoteField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field label="Note" wide>
      <TextArea maxLength={400} placeholder="Optional" value={value} onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
});

export const FileField = memo(function FileField({
  label,
  onFile,
}: {
  label: string;
  onFile: (file: File | null) => void;
}) {
  return (
    <Field label={label} wide>
      <TextInput
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        onChange={(event) => onFile(event.target.files?.[0] ?? null)}
      />
    </Field>
  );
});
