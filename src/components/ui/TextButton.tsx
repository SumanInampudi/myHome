import { memo, type ButtonHTMLAttributes, type ReactNode } from "react";
import { NavLink } from "react-router-dom";

export const TextButton = memo(function TextButton({ className, type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={["text-btn", className].filter(Boolean).join(" ")} {...props} />;
});

export function TextLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <NavLink to={to} className="text-link">
      {children}
    </NavLink>
  );
}
