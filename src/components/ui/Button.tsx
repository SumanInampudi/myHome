import { memo, type ButtonHTMLAttributes } from "react";

type Tone = "primary" | "ghost" | "danger";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: Tone;
  size?: "small";
  pressed?: boolean;
};

export const Button = memo(function Button({ tone = "ghost", size, pressed, className, type = "button", ...props }: Props) {
  const classes = ["btn", tone, size === "small" ? "small" : "", pressed ? "pressed" : "", className].filter(Boolean).join(" ");
  return <button type={type} className={classes} aria-pressed={pressed} {...props} />;
});
