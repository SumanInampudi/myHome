import { getSettings } from "../settings";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { api } from "../api";
import { BackButton } from "../components/ui/BackButton";
import { Banner, Button, Icon, Skeleton, useTitle } from "../components/ui";
import { addMonths, areAmountsHidden, showsPaise, formatDate, formatMonthLong, money, todayISO, withAmountsShown } from "../format";
import { useLoad } from "../useLoad";

type Line = { name: string; totalCents: number };
type Sheet = {
  cameInCents: number;
  wentOutCents: number;
  keptCents: number;
  byCategory: Line[];
  byIncome: Line[];
  bought: Line[];
  sold: Line[];
  boughtCents: number;
  soldCents: number;
};
type MonthSheet = Sheet & { month: string };
type YearSheet = Sheet & {
  year: number;
  months: { month: string; cameInCents: number; wentOutCents: number; keptCents: number }[];
};

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function percentOf(part: number, total: number): string {
  return total > 0 ? `${((part / total) * 100).toFixed(1)}%` : "—";
}

function Table({ title, rows, empty, totalLabel }: { title: string; rows: Line[]; empty: string; totalLabel: string }) {
  const total = rows.reduce((sum, row) => sum + row.totalCents, 0);
  return (
    <section>
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="statement-quiet">{empty}</p>
      ) : (
        <table>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <td>{row.name}</td>
                <td className="statement-dim">{percentOf(row.totalCents, total)}</td>
                <td>{money(row.totalCents)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>{totalLabel}</td>
              <td />
              <td>{money(total)}</td>
            </tr>
          </tfoot>
        </table>
      )}
    </section>
  );
}

function Numbers({ sheet }: { sheet: Sheet }) {
  return (
    <div className="statement-numbers">
      <div>
        <span>Money in</span>
        <strong className="in">{money(sheet.cameInCents)}</strong>
      </div>
      <div>
        <span>Money out</span>
        <strong className="out">{money(sheet.wentOutCents)}</strong>
      </div>
      <div>
        <span>{sheet.keptCents < 0 ? "Short" : "Left"}</span>
        <strong className={sheet.keptCents < 0 ? "out" : "in"}>{money(Math.abs(sheet.keptCents))}</strong>
      </div>
    </div>
  );
}

function Body({ sheet, period, months }: { sheet: Sheet; period: string; months?: YearSheet["months"] }) {
  const active = (months ?? []).filter((row) => row.cameInCents > 0 || row.wentOutCents > 0);
  return (
    <article className="statement">
      <header className="statement-head">
        <div className="statement-brand">
          <strong>My Pocket</strong>
        </div>
        <div className="statement-title">
          <span>Statement</span>
          <h1>{period}</h1>
          <small>Prepared {formatDate(todayISO())}</small>
        </div>
      </header>
      <Numbers sheet={sheet} />
      {active.length > 0 ? (
        <section>
          <h3>By month</h3>
          <table>
            <thead>
              <tr>
                <th>Month</th>
                <th>In</th>
                <th>Out</th>
                <th>Left</th>
              </tr>
            </thead>
            <tbody>
              {active.map((row) => (
                <tr key={row.month}>
                  <td>{SHORT[Number(row.month.slice(5, 7)) - 1]}</td>
                  <td>{money(row.cameInCents)}</td>
                  <td>{money(row.wentOutCents)}</td>
                  <td className={row.keptCents < 0 ? "out" : "in"}>{money(row.keptCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
      <div className="statement-split">
        <Table title="Expenses" rows={sheet.byCategory} empty="No expenses in this period." totalLabel="Total out" />
        <Table title="Income" rows={sheet.byIncome} empty="No income in this period." totalLabel="Total in" />
      </div>
      {sheet.bought.length > 0 || sheet.sold.length > 0 ? (
        <div className="statement-split">
          <Table title="Invested" rows={sheet.bought} empty="No purchases in this period." totalLabel="Bought" />
          <Table title="Sold" rows={sheet.sold} empty="No sales in this period." totalLabel="Sold" />
        </div>
      ) : null}
      <footer className="statement-foot">Investments are listed separately. They are not counted as expenses.</footer>
    </article>
  );
}

export function Statement() {
  const [params, setParams] = useSearchParams();
  const thisMonth = todayISO().slice(0, 7);
  const thisYear = Number(thisMonth.slice(0, 4));
  const askedYear = params.get("year");
  const yearly = askedYear !== null;
  const year = askedYear && /^\d{4}$/.test(askedYear) && Number(askedYear) <= thisYear ? Number(askedYear) : thisYear;
  const askedMonth = params.get("month") ?? "";
  const month = /^\d{4}-\d{2}$/.test(askedMonth) && askedMonth <= thisMonth ? askedMonth : thisMonth;
  const monthSheet = useLoad(() => (yearly ? Promise.resolve(null) : api<MonthSheet>(`/api/pocket-sheet?month=${month}`)), `${yearly}-${month}`);
  const yearSheet = useLoad(() => (yearly ? api<YearSheet>(`/api/pocket-sheet?year=${year}`) : Promise.resolve(null)), `${yearly}-${year}`);
  const period = yearly ? String(year) : formatMonthLong(month);
  useTitle(`My Pocket statement ${period}`);

  const monthData = !yearly && monthSheet.data?.month === month ? monthSheet.data : null;
  const yearData = yearly && yearSheet.data?.year === year ? yearSheet.data : null;
  const ready = yearly ? yearData : monthData;
  const error = yearly ? yearSheet.error : monthSheet.error;

  const holder = useRef<HTMLDivElement>(null);
  const made = useRef<{ data: unknown; file: File } | null>(null);
  const [sharing, setSharing] = useState<"idle" | "making" | "ready">("idle");
  const [notice, setNotice] = useState("");
  const copyRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);

  function go(delta: number) {
    setNotice("");
    if (yearly) {
      setParams({ year: String(year + delta) }, { replace: true });
      return;
    }
    const next = addMonths(month, delta);
    setParams(next === thisMonth ? {} : { month: next }, { replace: true });
  }

  function showYearly(on: boolean) {
    if (on === yearly) return;
    setNotice("");
    if (on) {
      setParams({ year: month.slice(0, 4) }, { replace: true });
      return;
    }
    const last = `${year}-12`;
    setParams(last >= thisMonth ? {} : { month: last }, { replace: true });
  }

  async function sharePdf() {
    const sheets = holder.current?.querySelectorAll<HTMLElement>(".statement");
    if (!ready || !sheets?.length || sharing === "making") return;
    setNotice("");
    let file = made.current?.data === ready ? made.current.file : null;
    if (!file) {
      setSharing("making");
      try {
        const { statementPdf } = await import("../statementPdf");
        let blob: Blob;
        if (areAmountsHidden() || !showsPaise() || getSettings().textSize !== "normal") {
          // A shared statement always carries the exact amounts at the standard size.
          try {
            withAmountsShown(() => flushSync(() => setExporting(true)));
            const shown = copyRef.current?.querySelector<HTMLElement>(".statement");
            if (!shown) throw new Error("No statement");
            blob = await statementPdf(shown);
          } finally {
            setExporting(false);
          }
        } else {
          blob = await statementPdf(sheets[0]);
        }
        file = new File([blob], `My Pocket statement ${period}.pdf`, { type: "application/pdf" });
        made.current = { data: ready, file };
      } catch {
        setSharing("idle");
        setNotice("Couldn’t make the PDF. Try again.");
        return;
      }
    }
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: `My Pocket statement ${period}` });
        setSharing("idle");
      } catch (err) {
        setSharing(err instanceof DOMException && err.name === "NotAllowedError" ? "ready" : "idle");
      }
      return;
    }
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    setSharing("idle");
    setNotice("This device can’t share files, so the PDF was downloaded.");
  }

  const view = monthData ? (
    <Body sheet={monthData} period={formatMonthLong(month)} />
  ) : yearData ? (
    <Body sheet={yearData} period={String(yearData.year)} months={yearData.months} />
  ) : null;

  return (
    <div className="page statement-page">
      <div className="statement-bar print-hide">
        <BackButton to="/books/reports" />
        <div className="statement-months">
          <Button size="small" aria-label={yearly ? "Previous year" : "Previous month"} onClick={() => go(-1)} disabled={yearly ? year <= 2000 : false}>
            <Icon name="prev" />
          </Button>
          <strong>{period}</strong>
          <Button size="small" aria-label={yearly ? "Next year" : "Next month"} onClick={() => go(1)} disabled={yearly ? year >= thisYear : month >= thisMonth}>
            <Icon name="next" />
          </Button>
          <Button tone="primary" size="small" className="statement-share" onClick={() => void sharePdf()} disabled={!ready || sharing === "making"}>
            <Icon name="share" /> {sharing === "making" ? "Making…" : sharing === "ready" ? "Tap to share" : "Share"}
          </Button>
        </div>
      </div>
      <div className="statement-tabs print-hide" role="tablist" aria-label="Statement period">
        <button type="button" className={yearly ? "" : "on"} aria-pressed={!yearly} onClick={() => showYearly(false)}>
          Month
        </button>
        <button type="button" className={yearly ? "on" : ""} aria-pressed={yearly} onClick={() => showYearly(true)}>
          Year
        </button>
      </div>
      {notice ? <p className="statement-tip print-hide">{notice}</p> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {!ready && !error ? <Skeleton label="Preparing the statement…" /> : null}
      <div ref={holder}>{view}</div>
      {exporting ? (
        <div ref={copyRef} className="statement-copy" aria-hidden="true">
          {monthData ? <Body sheet={monthData} period={formatMonthLong(month)} /> : null}
          {yearData ? <Body sheet={yearData} period={String(yearData.year)} months={yearData.months} /> : null}
        </div>
      ) : null}
    </div>
  );
}
