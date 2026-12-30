import { useState, type InputHTMLAttributes } from "react";
import { Icon } from "./ui/Icon";

export function PasswordInput({
  value,
  onChange,
  onFocus,
  ...input
}: {
  value: string;
  onChange: (value: string) => void;
  onFocus?: InputHTMLAttributes<HTMLInputElement>["onFocus"];
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  const [show, setShow] = useState(false);
  return (
    <span className="password-in">
      <input
        {...input}
        type={show ? "text" : "password"}
        value={value}
        onFocus={onFocus}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="icon-btn"
        aria-label={show ? "Hide password" : "Show password"}
        aria-pressed={show}
        title={show ? "Hide password" : "Show password"}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setShow((open) => !open)}
      >
        <Icon name={show ? "eyeoff" : "eye"} />
      </button>
    </span>
  );
}
