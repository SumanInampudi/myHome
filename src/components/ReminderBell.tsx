import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import { api, errorMessage } from "../api";
import { formatDateShort, money } from "../format";
import { useAmountDisplay } from "../hideAmounts";
import { setAppBadge } from "../notifications";
import { ALERT_ICONS, markRemindersSeen, refreshReminders, useReminders, type ReminderAlert } from "../reminders";
import { Icon } from "./ui";

const SHOWN = 8;

export function ReminderBell() {
  const { data, error } = useReminders();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const [box, setBox] = useState({ top: 0, right: 0 });
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const count = data?.count ?? 0;
  useAmountDisplay();

  useEffect(() => {
    if (data) setAppBadge(data.count);
  }, [data]);

  useEffect(() => () => setAppBadge(0), []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    }
    const close = () => setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = button.current?.getBoundingClientRect();
    if (rect) setBox({ top: rect.bottom + 8, right: Math.max(8, window.innerWidth - rect.right - 40) });
    setFresh(new Set(data?.alerts.filter((alert) => alert.unread).map((alert) => alert.key)));
    setProblem("");
    setOpen(true);
    void markRemindersSeen();
  }

  async function finish(alert: ReminderAlert) {
    setBusy(alert.key);
    setProblem("");
    try {
      await api(`/api/reminders/${alert.reminderId}/done`, { method: "POST", body: JSON.stringify({ dueOn: alert.dueOn }) });
      await refreshReminders();
    } catch (err) {
      setProblem(errorMessage(err, "Could not mark that reminder done."));
    } finally {
      setBusy(null);
    }
  }

  const alerts = [...(data?.alerts ?? [])].sort((a, b) => Number(fresh.has(b.key)) - Number(fresh.has(a.key)));

  return (
    <>
      <button
        ref={button}
        type="button"
        className={open || pathname === "/books/reminders" ? "icon-btn banner-refresh banner-bell active" : "icon-btn banner-refresh banner-bell"}
        aria-label={count > 0 ? `Reminders, ${count} waiting` : "Reminders"}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Reminders"
        onClick={toggle}
      >
        <Icon name="bell" />
        {count > 0 ? <i className="bell-count" aria-hidden="true">{count > 99 ? "99+" : count}</i> : null}
      </button>
      {open
        ? createPortal(
            <div ref={panel} className="bell-pop" role="dialog" aria-label="Reminders" style={{ top: box.top, right: box.right }}>
              <header>
                <h2>Reminders</h2>
                {fresh.size > 0 ? <span>{fresh.size} new</span> : null}
              </header>
              {problem || error ? <p className="bell-error" role="alert">{problem || error}</p> : null}
              {data && alerts.length === 0 ? (
                <p className="bell-empty">
                  <Icon name="check" /> You’re all caught up.
                </p>
              ) : null}
              {!data && !error ? <p className="bell-empty">Loading…</p> : null}
              {alerts.length > 0 ? (
                <ul>
                  {alerts.slice(0, SHOWN).map((alert) => (
                    <li key={alert.key} className={fresh.has(alert.key) ? "fresh" : undefined}>
                      <Link to={alert.to} onClick={() => setOpen(false)}>
                        <span className={`bell-icon ${alert.kind}`}>
                          <Icon name={ALERT_ICONS[alert.kind]} />
                        </span>
                        <span className="bell-copy">
                          <b>{alert.title}</b>
                          <small className={alert.late ? "late" : undefined}>
                            {alert.dueOn ? `${alert.status} · ${formatDateShort(alert.dueOn)}` : alert.since ? `Oldest from ${formatDateShort(alert.since)}` : alert.detail}
                            {alert.amountCents != null ? ` · ${money(alert.amountCents)}` : ""}
                          </small>
                        </span>
                        {fresh.has(alert.key) ? <i className="bell-dot" aria-label="New" /> : null}
                      </Link>
                      {alert.reminderId ? (
                        <button type="button" className="icon-btn bell-done" aria-label={`Mark ${alert.title} done`} title="Mark done" disabled={busy === alert.key} onClick={() => void finish(alert)}>
                          <Icon name="check" />
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              <footer>
                <Link to="/books/reminders" onClick={() => setOpen(false)}>
                  {alerts.length > SHOWN ? `See all ${alerts.length} reminders` : "See all reminders"}
                </Link>
              </footer>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
