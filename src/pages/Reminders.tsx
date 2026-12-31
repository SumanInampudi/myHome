import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { Repeat } from "../../worker/reminderDates";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { joinMeta, PersonName } from "../components/Avatar";
import { DetailList, PeekList, PeekRow } from "../components/PeekList";
import { Banner, BottomSheet, Button, Icon, IndianDateInput, PageHeader, SheetActions, Skeleton, useTitle } from "../components/ui";
import { askConfirm } from "../confirm";
import { closeForm, useFormGuard } from "../unsaved";
import { formatDateLong, formatDateShort, formatDateTime, money, todayISO } from "../format";
import { useAmountDisplay } from "../hideAmounts";
import { swipeBtn } from "../listSwipe";
import { ALERT_ICONS, automaticAlerts, dueText, markRemindersSeen, refreshReminders, useReminders, type Reminder } from "../reminders";

const REPEAT_LABELS: Record<Repeat, string> = { none: "Does not repeat", monthly: "Every month", yearly: "Every year" };
const SNOOZES = [
  { days: 1, label: "Tomorrow" },
  { days: 3, label: "3 days" },
  { days: 7, label: "1 week" },
];

type Draft = { id: string | null; title: string; note: string; dueOn: string; repeat: Repeat; assigneeId: string };

export function Reminders() {
  const { user } = useAuth();
  const { data, error } = useReminders();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [draft, setDraft] = useState<Draft | null>(null);
  const reminderDirty = useFormGuard(Boolean(draft), draft);
  const closeDraft = () => void closeForm(reminderDirty, () => setDraft(null));
  const [detailId, setDetailId] = useState<string | null>(() => searchParams.get("focus"));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [showDone, setShowDone] = useState(false);
  useAmountDisplay();
  useTitle("Reminders · My Pocket");

  useEffect(() => {
    const focus = searchParams.get("focus");
    if (!focus) return;
    setDetailId(focus);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const unread = data?.unread ?? 0;
  useEffect(() => {
    if (unread > 0) void markRemindersSeen();
  }, [unread]);

  const open = data?.reminders ?? [];
  const soon = open.filter((item) => item.active);
  const later = open.filter((item) => !item.active);
  const done = data?.done ?? [];
  const automatic = data ? automaticAlerts(data) : [];
  const detail = [...open, ...done].find((item) => item.id === detailId) ?? null;

  function patch(next: Partial<Draft>) {
    setDraft((current) => (current ? { ...current, ...next } : current));
  }

  function beginAdd() {
    setFormError("");
    setNotice("");
    setDraft({ id: null, title: "", note: "", dueOn: todayISO(), repeat: "none", assigneeId: "" });
  }

  function beginEdit(item: Reminder) {
    setDetailId(null);
    setFormError("");
    setNotice("");
    setDraft({ id: item.id, title: item.title, note: item.note, dueOn: item.dueOn, repeat: item.repeat, assigneeId: item.assigneeId ?? "" });
  }

  async function run(action: () => Promise<string>, fallback: string) {
    setSaving(true);
    setFormError("");
    setNotice("");
    try {
      const message = await action();
      await refreshReminders();
      setDetailId(null);
      setDraft(null);
      setNotice(message);
    } catch (err) {
      setFormError(errorMessage(err, fallback));
    } finally {
      setSaving(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const { id, ...body } = draft;
    void run(async () => {
      await api(id ? `/api/reminders/${id}` : "/api/reminders", { method: id ? "PATCH" : "POST", body: JSON.stringify(body) });
      return id ? "Reminder saved." : "Reminder added.";
    }, "Could not save that reminder.");
  }

  function finish(item: Reminder) {
    void run(async () => {
      const { nextDueOn } = await api<{ nextDueOn: string | null }>(`/api/reminders/${item.id}/done`, { method: "POST", body: JSON.stringify({ dueOn: item.dueOn }) });
      return nextDueOn ? `Done. “${item.title}” comes back on ${formatDateLong(nextDueOn)}.` : `“${item.title}” is done.`;
    }, "Could not mark that reminder done.");
  }

  function snooze(item: Reminder, days: number) {
    void run(async () => {
      const { snoozedUntil } = await api<{ snoozedUntil: string | null }>(`/api/reminders/${item.id}/snooze`, { method: "POST", body: JSON.stringify({ days }) });
      return snoozedUntil ? `Snoozed until ${formatDateLong(snoozedUntil)}.` : "Snooze cleared.";
    }, "Could not snooze that reminder.");
  }

  function reopen(item: Reminder) {
    void run(async () => {
      await api(`/api/reminders/${item.id}/reopen`, { method: "POST", body: "{}" });
      return `“${item.title}” is open again.`;
    }, "Could not reopen that reminder.");
  }

  async function remove(item: Reminder) {
    const ok = await askConfirm({ title: "Remove reminder", message: `Remove “${item.title}”?`, confirmLabel: "Remove reminder", danger: true });
    if (!ok) return;
    void run(async () => {
      await api(`/api/reminders/${item.id}`, { method: "DELETE" });
      return "Reminder removed.";
    }, "Could not remove that reminder.");
  }

  function openDetail(item: Reminder) {
    setFormError("");
    setDetailId(item.id);
  }

  const who = (item: Reminder) => (item.assigneeId ? "Only me" : "Everyone");

  const row = (item: Reminder) => (
    <PeekRow
      key={item.id}
      lead={<Icon name={item.doneAt ? "check" : item.snoozedUntil ? "clock" : item.assigneeId ? "lock" : "bell"} />}
      title={item.title}
      meta={joinMeta([
        formatDateShort(item.dueOn),
        item.repeat !== "none" ? REPEAT_LABELS[item.repeat] : "",
        item.assigneeId ? who(item) : "",
      ])}
      value={
        item.doneAt ? (
          <span className="status-chip paid">Done</span>
        ) : item.snoozedUntil ? (
          <span className="status-chip">Snoozed</span>
        ) : (
          <span className={`status-chip ${item.daysLeft < 0 ? "overdue" : item.active ? "due-week" : "upcoming"}`}>{dueText(item.daysLeft)}</span>
        )
      }
      onOpen={() => openDetail(item)}
      swipeId={`reminder-${item.id}`}
      swipeStart={item.doneAt ? [swipeBtn("open", "Reopen", "refresh", "open", () => reopen(item))] : [swipeBtn("done", "Done", "check", "done", () => finish(item))]}
      swipeEnd={item.doneAt ? [] : [swipeBtn("snooze", "Snooze", "clock", "snooze", () => snooze(item, 1))]}
    />
  );

  return (
    <div className="page reminders-page">
      <PageHeader
        back="/books"
        title="Reminders"
        lede={data ? `Reminders and bills show up ${data.lead === 1 ? "1 day" : `${data.lead} days`} before they are due.` : "What needs doing and when."}
        action={
          <Button tone="primary" onClick={beginAdd}>
            <Icon name="plus" /> New reminder
          </Button>
        }
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {notice ? <Banner tone="ok">{notice}</Banner> : null}
      {!data && !error ? <Skeleton label="Loading reminders…" /> : null}

      {data && !open.length && !automatic.length ? <p className="empty">Nothing needs your attention. Add a reminder for anything you don’t want to miss.</p> : null}

      {soon.length ? (
        <section className="reminder-group">
          <h2>Due soon</h2>
          <PeekList swipe>{soon.map(row)}</PeekList>
        </section>
      ) : null}

      {automatic.length ? (
        <section className="reminder-group">
          <h2>From your books</h2>
          <PeekList>
            {automatic.map((item) => (
              <PeekRow
                key={item.key}
                lead={<Icon name={ALERT_ICONS[item.kind]} />}
                title={item.title}
                meta={joinMeta([item.dueOn ? formatDateShort(item.dueOn) : item.since ? `Oldest from ${formatDateShort(item.since)}` : item.detail, item.amountCents != null ? money(item.amountCents) : ""])}
                value={<span className={`status-chip ${item.late ? "overdue" : "due-week"}`}>{item.status}</span>}
                onOpen={() => navigate(item.to)}
              />
            ))}
          </PeekList>
        </section>
      ) : null}

      {later.length ? (
        <section className="reminder-group">
          <h2>Coming up</h2>
          <PeekList swipe>{later.map(row)}</PeekList>
        </section>
      ) : null}

      {done.length ? (
        <section className="reminder-group">
          <button type="button" className="text-btn" aria-expanded={showDone} onClick={() => setShowDone((value) => !value)}>
            {showDone ? "Hide finished reminders" : `Show finished reminders (${done.length})`}
          </button>
          {showDone ? <PeekList swipe>{done.map(row)}</PeekList> : null}
        </section>
      ) : null}

      {data ? (
        <p className="reminder-hint">
          Change which reminders appear and when in <Link className="text-link" to="/books/settings#notifications">Settings</Link>.
        </p>
      ) : null}

      <BottomSheet open={Boolean(detail)} title={detail?.title ?? "Reminder"} dialog autoFocus={false} onClose={() => setDetailId(null)}>
        {detail ? (
          <div className="detail-sheet">
            {formError ? <Banner tone="error">{formError}</Banner> : null}
            <DetailList
              rows={[
                { label: "Due", value: detail.doneAt ? formatDateLong(detail.dueOn) : `${formatDateLong(detail.dueOn)} · ${dueText(detail.daysLeft)}` },
                { label: "Repeats", value: REPEAT_LABELS[detail.repeat] },
                { label: "Visible to", value: who(detail) },
                ...(detail.note ? [{ label: "Note", value: <span className="reminder-note">{detail.note}</span> }] : []),
                ...(detail.snoozedUntil ? [{ label: "Snoozed until", value: formatDateLong(detail.snoozedUntil) }] : []),
                ...(detail.doneAt ? [{ label: "Done", value: <><PersonName name={detail.doneByName ?? "Someone"} id={detail.doneById} /> · {formatDateTime(detail.doneAt)}</> }] : []),
                { label: "Added by", value: <PersonName name={detail.createdByName} id={detail.createdById} /> },
              ]}
            />
            {detail.doneAt ? (
              <div className="reminder-actions">
                <Button disabled={saving} onClick={() => reopen(detail)}>
                  <Icon name="refresh" /> Reopen
                </Button>
              </div>
            ) : (
              <>
                <div className="reminder-actions">
                  <Button tone="primary" disabled={saving} onClick={() => finish(detail)}>
                    <Icon name="check" /> Mark done
                  </Button>
                </div>
                {detail.active || detail.snoozedUntil ? (
                  <div className="reminder-snooze" role="group" aria-label="Snooze">
                    <span><Icon name="clock" /> Snooze</span>
                    {SNOOZES.map((option) => (
                      <Button key={option.days} size="small" disabled={saving} onClick={() => snooze(detail, option.days)}>
                        {option.label}
                      </Button>
                    ))}
                    {detail.snoozedUntil ? (
                      <Button size="small" disabled={saving} onClick={() => snooze(detail, 0)}>
                        Stop snoozing
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}
            <div className="detail-actions">
              {detail.doneAt ? null : (
                <button className="icon-btn" type="button" aria-label={`Edit ${detail.title}`} title="Edit" disabled={saving} onClick={() => beginEdit(detail)}>
                  <Icon name="pencil" />
                </button>
              )}
              <button className="icon-btn danger" type="button" aria-label={`Remove ${detail.title}`} title="Remove" disabled={saving} onClick={() => void remove(detail)}>
                <Icon name="trash" />
              </button>
            </div>
          </div>
        ) : null}
      </BottomSheet>

      <BottomSheet open={Boolean(draft)} title={draft?.id ? "Edit reminder" : "New reminder"} onClose={closeDraft}>
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        {draft ? (
          <form className="sheet-stack" onSubmit={save}>
            <label className="exp-field">
              <span>Reminder</span>
              <input required minLength={2} maxLength={80} aria-label="Reminder" placeholder="Renew insurance" value={draft.title} onChange={(event) => patch({ title: event.target.value })} />
            </label>
            <label className="exp-field">
              <span>Due on</span>
              <IndianDateInput required label="Due on" value={draft.dueOn} onChange={(dueOn) => patch({ dueOn })} />
            </label>
            <label className="exp-field">
              <span>Repeats</span>
              <select aria-label="Repeats" value={draft.repeat} onChange={(event) => patch({ repeat: event.target.value as Repeat })}>
                {(Object.keys(REPEAT_LABELS) as Repeat[]).map((id) => (
                  <option key={id} value={id}>{REPEAT_LABELS[id]}</option>
                ))}
              </select>
            </label>
            <label className="exp-field">
              <span>Visible to</span>
              <select aria-label="Visible to" value={draft.assigneeId} onChange={(event) => patch({ assigneeId: event.target.value })}>
                <option value="">Everyone</option>
                {user && (!draft.id || open.find((item) => item.id === draft.id)?.createdById === user.id) ? <option value={user.id}>Only me</option> : null}
              </select>
            </label>
            <label className="exp-field">
              <span>Note</span>
              <textarea rows={2} maxLength={400} aria-label="Note" placeholder="Optional" value={draft.note} onChange={(event) => patch({ note: event.target.value })} />
            </label>
            <SheetActions saving={saving} onCancel={closeDraft} actionLabel={draft.id ? "Save changes" : "Add reminder"} actionIcon={draft.id ? "check" : "plus"} />
          </form>
        ) : null}
      </BottomSheet>
    </div>
  );
}
