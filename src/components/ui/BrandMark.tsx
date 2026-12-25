export function BrandMark() {
  return (
    <span className="pocket-mark" aria-hidden="true">
      <svg viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="13.2" />
        <circle className="pocket-mark-ring" cx="16" cy="16" r="9.4" />
        <text x="16" y="20.4" textAnchor="middle">
          ₹
        </text>
      </svg>
    </span>
  );
}
