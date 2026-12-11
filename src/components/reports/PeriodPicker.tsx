import { DateField } from "../ui/inputs";
import { Button } from "../ui/Button";

export type PeriodId = "month" | "year" | "all" | "custom";

const options: { id: PeriodId; label: string }[] = [
  { id: "month", label: "This month" },
  { id: "year", label: "This year" },
  { id: "all", label: "All time" },
  { id: "custom", label: "Custom" },
];

export function PeriodPicker({
  period,
  from,
  to,
  onPeriod,
  onFrom,
  onTo,
}: {
  period: PeriodId;
  from: string;
  to: string;
  onPeriod: (period: PeriodId) => void;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
}) {
  return (
    <div className="period">
      {options.map((option) => (
        <Button key={option.id} pressed={period === option.id} onClick={() => onPeriod(option.id)}>
          {option.label}
        </Button>
      ))}
      {period === "custom" ? (
        <>
          <DateField label="From" value={from} onChange={onFrom} />
          <DateField label="To" value={to} onChange={onTo} />
        </>
      ) : null}
    </div>
  );
}
