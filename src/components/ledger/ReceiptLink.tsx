import { Icon } from "../ui/Icon";

export function ReceiptLink({
  id,
  kind,
  name,
  compact = false,
}: {
  id: string;
  kind: "expenses" | "investments";
  name: string;
  compact?: boolean;
}) {
  return (
    <a
      className={compact ? "icon-btn" : "text-link"}
      href={`/api/${kind}/${id}/receipt`}
      target="_blank"
      rel="noreferrer"
      title={name}
      aria-label={`Open receipt ${name}`}
    >
      {compact ? <Icon name="paperclip" /> : name}
    </a>
  );
}
