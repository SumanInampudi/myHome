import { memo } from "react";

export const Stat = memo(function Stat({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: "position" | "down";
}) {
  const className = tone === "down" ? "stat position down" : tone === "position" ? "stat position" : "stat";
  return (
    <article className={className}>
      <span>{label}</span>
      <strong>{value}</strong>
      {detail ? <small>{detail}</small> : null}
    </article>
  );
});
