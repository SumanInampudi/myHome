import { BankPick } from "../bankLogos";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { banksOf, cardsOf, type AccountList } from "../accounts";
import { ProfilePhoto } from "../components/Avatar";
import { CategoryBadge } from "../components/NamedLabel";
import { PasskeySetting } from "../components/PasskeySetting";
import { TAB_CHOICES } from "../components/PhoneNav";
import { PushSetting } from "../components/PushSetting";
import { Banner, Button, Field, Icon, PageHeader, Panel, useTitle } from "../components/ui";
import type { IconName } from "../components/ui/Icon";
import { askConfirm } from "../confirm";
import { formatIndianMoneyInput, groupIndianDigits, money } from "../format";
import {
  CARD_REMINDER_DAYS,
  DEFAULT_QUICK_AMOUNTS,
  DEFAULT_SETTINGS,
  DEFAULT_TABS,
  MAX_FAVORITES,
  OPTIONAL_ALERTS,
  REMINDER_DAYS,
  REMINDER_LEAD_DAYS,
  REPORT_PERIODS,
  START_PAGES,
  SUMMARY_EVERY,
  SUMMARY_HOURS,
  TEXT_SIZES,
  updateSettings,
  useSaveState,
  useSettings,
  WEEKDAYS,
  type OptionalAlert,
  type Settings as SettingsValue,
} from "../settings";
import { PALETTES, useTheme } from "../theme";
import type { NamedOption } from "../types";
import { useLoad } from "../useLoad";
import { PasswordForm } from "./Password";

const TEXT_LABELS: Record<SettingsValue["textSize"], string> = { small: "Small", normal: "Normal", large: "Large", xlarge: "Extra large" };
const PERIOD_LABELS: Record<SettingsValue["reportPeriod"], string> = { week: "This week", month: "This month", year: "This year", all: "All time" };
const SUMMARY_LABELS: Record<SettingsValue["summaryEvery"], string> = { daily: "Every day", weekly: "Every week", off: "Off" };
const WEEKDAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ALERT_LABELS: Record<OptionalAlert, { label: string; hint: string }> = {
  bill: { label: "Bills", hint: "Unpaid bills this month." },
  document: { label: "Documents", hint: "Documents that expire soon." },
  review: { label: "Reviews", hint: "Entries waiting for a review." },
  unlocked: { label: "Unlocked entries", hint: "Entries that are not locked yet." },
  card: { label: "Card payments", hint: "Credit card payments that are due." },
};
const SETTING_SECTIONS: { id: string; title: string; hint: string; icon: IconName }[] = [
  { id: "profile", title: "Profile", hint: "Name, photo, and email", icon: "person" },
  { id: "expenses", title: "Expenses", hint: "Payment, favorites, and quick amounts", icon: "cash" },
  { id: "display", title: "Display", hint: "Theme, text size, and hidden amounts", icon: "sun" },
  { id: "navigation", title: "Navigation", hint: "Start page, reports, and tabs", icon: "home" },
  { id: "notifications", title: "Notifications", hint: "Reminders, summaries, and alerts", icon: "bell" },
  { id: "account", title: "Account", hint: "Face ID, password, and other devices", icon: "lock" },
];
function hourLabel(hour: number) {
  const suffix = hour < 12 ? "am" : "pm";
  const shown = hour % 12 || 12;
  return `${shown}:00 ${suffix}`;
}
function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="setting-toggle" onClick={() => onChange(!checked)}>
      <span>
        <b>{label}</b>
        {hint ? <small>{hint}</small> : null}
      </span>
      <i aria-hidden="true" />
    </button>
  );
}

function Group({ label, hint, action, children }: { label: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="setting-group" role="group" aria-label={label}>
      <div className="setting-group-head">
        <span>{label}</span>
        {action}
      </div>
      {hint ? <small>{hint}</small> : null}
      {children}
    </div>
  );
}

function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (next: T) => void }) {
  return (
    <Field label={label}>
      <select value={String(value)} onChange={(event) => onChange(options.find((option) => String(option.id) === event.target.value)?.id ?? value)}>
        {options.map((option) => (
          <option key={String(option.id)} value={String(option.id)}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

function QuickAmounts({ values }: { values: number[] }) {
  const fill = (list: number[]) => [0, 1, 2, 3].map((index) => (list[index] ? String(list[index]) : ""));
  const [draft, setDraft] = useState(() => fill(values));
  const key = values.join(",");

  useEffect(() => {
    setDraft(fill(key.split(",").map(Number)));
  }, [key]);

  function commit() {
    const next = [...new Set(draft.map(Number).filter((n) => n > 0))];
    if (!next.length) {
      setDraft(fill(values));
      return;
    }
    if (next.join(",") !== key) updateSettings({ quickAmounts: next });
    else setDraft(fill(values));
  }

  return (
    <Group
      label="Quick amounts"
      hint="The four amount buttons on the expense form."
      action={
        key !== DEFAULT_QUICK_AMOUNTS.join(",") ? (
          <button type="button" className="setting-reset" onClick={() => updateSettings({ quickAmounts: DEFAULT_QUICK_AMOUNTS })}>
            Reset
          </button>
        ) : null
      }
    >
      <div className="setting-amounts">
        {draft.map((value, index) => (
          <label key={index}>
            <span aria-hidden="true">₹</span>
            <input
              inputMode="numeric"
              aria-label={`Quick amount ${index + 1}`}
              value={formatIndianMoneyInput(value)}
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 7);
                setDraft((current) => current.map((item, at) => (at === index ? digits : item)));
              }}
              onFocus={(event) => event.currentTarget.select()}
              onBlur={commit}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
          </label>
        ))}
      </div>
    </Group>
  );
}

export function Settings() {
  const { user } = useAuth();
  const { hash } = useLocation();
  const section = SETTING_SECTIONS.find((item) => item.id === hash.replace("#", ""));
  const settings = useSettings();
  const save = useSaveState();
  const { palette, setPalette } = useTheme();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [deviceNote, setDeviceNote] = useState("");
  const [deviceError, setDeviceError] = useState("");
  const [ending, setEnding] = useState(false);
  useTitle("Settings · My Pocket");

  const { data, error } = useLoad(async () => {
    const [categories, payments, list] = await Promise.all([
      api<{ categories: NamedOption[] }>("/api/expense-categories"),
      api<{ paymentMethods: NamedOption[] }>("/api/payment-methods"),
      api<AccountList>("/api/accounts"),
    ]);
    return {
      categories: [...categories.categories].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" })),
      payments: payments.paymentMethods,
      accounts: [...banksOf(list.accounts), ...cardsOf(list.accounts)],
    };
  });

  const payments = data?.payments ?? [];
  const categories = data?.categories ?? [];
  const accounts = data?.accounts ?? [];
  const favorites = settings.favoriteTypes.filter((id) => categories.some((category) => category.id === id));
  const paymentId = payments.some((method) => method.id === settings.paymentMethodId) ? settings.paymentMethodId : "";
  const accountId = accounts.some((account) => account.id === settings.accountId) ? settings.accountId : "";

  function toggleFavorite(id: string) {
    const next = favorites.includes(id) ? favorites.filter((item) => item !== id) : [...favorites, id];
    updateSettings({ favoriteTypes: next });
  }

  function setTab(index: number, to: string) {
    const next = [...settings.tabs];
    const other = next.indexOf(to);
    if (other >= 0) next[other] = next[index];
    next[index] = to;
    updateSettings({ tabs: next });
  }

  async function signOutOthers() {
    const ok = await askConfirm({
      title: "Sign out of other devices",
      message: "Every other phone or computer signed in to your account will need to sign in again. This device stays signed in.",
      confirmLabel: "Sign out others",
      danger: true,
    });
    if (!ok) return;
    setDeviceNote("");
    setDeviceError("");
    setEnding(true);
    try {
      const { ended } = await api<{ ended: number }>("/api/profile/sign-out-others", { method: "POST", body: "{}" });
      setDeviceNote(ended === 0 ? "No other devices were signed in." : `Signed out of ${groupIndianDigits(String(ended))} other ${ended === 1 ? "session" : "sessions"}.`);
    } catch (err) {
      setDeviceError(errorMessage(err, "Could not sign out other devices."));
    } finally {
      setEnding(false);
    }
  }

  async function resetAll() {
    const ok = await askConfirm({
      title: "Reset settings",
      message: "Put all of your personal settings back to how My Pocket started?",
      confirmLabel: "Reset settings",
    });
    if (!ok) return;
    setPalette("flag");
    updateSettings({ ...DEFAULT_SETTINGS, palette: "flag" });
  }

  return (
    <div className="page settings-page">
      <PageHeader
        back={section ? "/books/settings" : "/books"}
        eyebrow={user?.name ?? "Account"}
        title={section ? section.title : "Settings"}
        lede={section ? "These choices are saved to your account and follow you to any device you sign in on." : "Open one section at a time. These choices follow you to any device you sign in on."}
        action={
          <span className={`setting-status ${save.status}`} role="status">
            {save.status === "saving" ? "Saving…" : save.status === "saved" ? (
              <>
                <Icon name="check" /> Saved
              </>
            ) : null}
          </span>
        }
      />
      {save.status === "error" ? <Banner tone="error">{save.error}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}

      {section ? null : (
        <div className="setting-sections">
          {SETTING_SECTIONS.map((item) => (
            <Link key={item.id} className="setting-section" to={`/books/settings#${item.id}`}>
              <Icon name={item.icon} />
              <span>
                <b>{item.title}</b>
                <small>{item.hint}</small>
              </span>
              <Icon name="next" />
            </Link>
          ))}
        </div>
      )}

      {section?.id === "profile" ? (
          <Panel title="Profile">
            <div className="settings-profile">
              <ProfilePhoto />
              <div className="settings-profile-who">
                <b>{user?.name}</b>
                <span>{user?.email}</span>
              </div>
            </div>
          </Panel>
      ) : null}

      {section?.id === "expenses" ? (
          <Panel title="Expenses">
            <div className="setting-list">
              <Choice
                label="Default payment method"
                value={paymentId}
                options={[{ id: "", label: "None, choose each time" }, ...payments.map((method) => ({ id: method.id, label: method.name }))]}
                onChange={(paymentMethodId) => updateSettings({ paymentMethodId })}
              />
              <QuickAmounts values={settings.quickAmounts} />
              <Group label="Favorite expense types" hint={`Pick up to ${MAX_FAVORITES}. They show first on the expense form.`}>
                <div className="setting-chips">
                  {categories.map((category) => {
                    const at = favorites.indexOf(category.id);
                    return (
                      <button
                        key={category.id}
                        type="button"
                        className={at >= 0 ? "on" : undefined}
                        aria-pressed={at >= 0}
                        disabled={at < 0 && favorites.length >= MAX_FAVORITES}
                        onClick={() => toggleFavorite(category.id)}
                      >
                        <CategoryBadge name={category.name} />
                        {category.name}
                        {at >= 0 ? <em>{at + 1}</em> : null}
                      </button>
                    );
                  })}
                </div>
              </Group>
              <Toggle label="Start with today’s lines open" checked={settings.linesOpen} onChange={(linesOpen) => updateSettings({ linesOpen })} />
              {accounts.length > 1 ? (
                <Field label="Default bank or card">
                  <BankPick name={accounts.find((account) => account.id === accountId && account.kind === "bank")?.name}>
                    <select value={accountId} onChange={(event) => updateSettings({ accountId: event.target.value })}>
                      <option value="">Last one used</option>
                      {accounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.kind === "card" ? `${account.name} (card)` : account.name}
                        </option>
                      ))}
                    </select>
                  </BankPick>
                </Field>
              ) : null}
            </div>
          </Panel>
      ) : null}

      {section?.id === "account" ? (
          <Panel title="Account">
            <div className="setting-list">
              <PasskeySetting />
              <Group
                label="Password"
                hint={passwordOpen ? "There is no reset email, so keep the new one somewhere you can find it." : undefined}
                action={
                  <Button size="small" aria-expanded={passwordOpen} onClick={() => setPasswordOpen((open) => !open)}>
                    <Icon name="lock" /> {passwordOpen ? "Close" : "Change password"}
                  </Button>
                }
              >
                {passwordOpen ? <PasswordForm /> : null}
              </Group>
              <Group
                label="Other devices"
                hint="Sign out everywhere else while staying signed in here."
                action={
                  <Button size="small" tone="danger" disabled={ending} onClick={() => void signOutOthers()}>
                    <Icon name="signout" /> {ending ? "Signing out…" : "Sign out others"}
                  </Button>
                }
              >
                {deviceNote ? <Banner tone="ok">{deviceNote}</Banner> : null}
                {deviceError ? <Banner tone="error">{deviceError}</Banner> : null}
              </Group>
            </div>
          </Panel>
      ) : null}

      {section?.id === "display" ? (
          <Panel title="Display">
            <div className="setting-list">
              <Group label="Theme" hint={PALETTES.find((option) => option.id === palette)?.name}>
                <div className="setting-themes">
                  {PALETTES.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={option.id === palette ? "on" : undefined}
                      aria-pressed={option.id === palette}
                      aria-label={option.name}
                      title={`${option.name}: ${option.note}`}
                      style={{ background: option.swatch[0], borderColor: option.id === palette ? option.swatch[1] : undefined }}
                      onClick={() => {
                        if (settings.palette !== option.id) setPalette(option.id);
                      }}
                    >
                      <i style={{ background: option.swatch[1] }} />
                      <i style={{ background: option.swatch[2] }} />
                    </button>
                  ))}
                </div>
              </Group>
              <Group label="Text size">
                <div className="setting-segments">
                  {TEXT_SIZES.map((size) => (
                    <button key={size} type="button" className={settings.textSize === size ? "on" : undefined} aria-pressed={settings.textSize === size} onClick={() => updateSettings({ textSize: size })}>
                      {TEXT_LABELS[size]}
                    </button>
                  ))}
                </div>
              </Group>
              <Toggle label="Animations" hint="Motion when pages open, amounts change, and entries are saved." checked={settings.animations} onChange={(animations) => updateSettings({ animations })} />
              <Toggle label="Show paise" hint={`Amounts look like ${money(125050)}.`} checked={settings.showPaise} onChange={(showPaise) => updateSettings({ showPaise })} />
              <Toggle label="Hide amounts when I open My Pocket" hint="Use the eye button at the top to show them." checked={settings.hideOnOpen} onChange={(hideOnOpen) => updateSettings({ hideOnOpen })} />
            </div>
          </Panel>
      ) : null}

      {section?.id === "navigation" ? (
          <Panel title="Navigation">
            <div className="setting-list">
              <Choice
                label="Start page"
                value={settings.startPage}
                options={START_PAGES.map((page) => ({ id: page.to as string, label: page.label }))}
                onChange={(startPage) => updateSettings({ startPage })}
              />
              <Choice label="Reports open on" value={settings.reportPeriod} options={REPORT_PERIODS.map((id) => ({ id, label: PERIOD_LABELS[id] }))} onChange={(reportPeriod) => updateSettings({ reportPeriod })} />
              <Group
                label="Phone tab bar"
                hint="The four tabs along the bottom, next to Menu."
                action={
                  settings.tabs.join() !== DEFAULT_TABS.join() ? (
                    <button type="button" className="setting-reset" onClick={() => updateSettings({ tabs: DEFAULT_TABS })}>
                      Reset
                    </button>
                  ) : null
                }
              >
                <ol className="setting-tabs">
                  {settings.tabs.map((to, index) => (
                    <li key={index}>
                      <Icon name={TAB_CHOICES.find((tab) => tab.to === to)?.icon ?? "home"} />
                      <select aria-label={`Tab ${index + 1}`} value={to} onChange={(event) => setTab(index, event.target.value)}>
                        {START_PAGES.map((page) => (
                          <option key={page.to} value={page.to}>
                            {page.label}
                          </option>
                        ))}
                      </select>
                    </li>
                  ))}
                </ol>
              </Group>
            </div>
          </Panel>
      ) : null}

      {section?.id === "notifications" ? (
          <Panel title="Reminders and notifications">
            <div className="setting-list">
              <PushSetting />
              <Choice
                label="Remind me about expiring documents"
                value={settings.reminderDays}
                options={REMINDER_DAYS.map((id) => ({ id: id as number, label: `${id} days before` }))}
                onChange={(reminderDays) => updateSettings({ reminderDays })}
              />
              <Choice
                label="Remind me about credit card payments"
                value={settings.cardReminderDays}
                options={CARD_REMINDER_DAYS.map((id) => ({ id: id as number, label: `${id} days before` }))}
                onChange={(cardReminderDays) => updateSettings({ cardReminderDays })}
              />
              <Group label="Reminder summary" hint="A notification listing what is waiting. Times are India time.">
                <Choice label="How often" value={settings.summaryEvery} options={SUMMARY_EVERY.map((id) => ({ id, label: SUMMARY_LABELS[id] }))} onChange={(summaryEvery) => updateSettings({ summaryEvery })} />
                {settings.summaryEvery === "off" ? null : (
                  <div className="setting-pair">
                    {settings.summaryEvery === "weekly" ? (
                      <Choice label="Day" value={settings.summaryWeekday} options={WEEKDAYS.map((id) => ({ id: id as number, label: WEEKDAY_LABELS[id] }))} onChange={(summaryWeekday) => updateSettings({ summaryWeekday })} />
                    ) : null}
                    <Choice label="Time" value={settings.summaryHour} options={SUMMARY_HOURS.map((id) => ({ id: id as number, label: hourLabel(id) }))} onChange={(summaryHour) => updateSettings({ summaryHour })} />
                  </div>
                )}
              </Group>
              <Group label="Notify me right away" hint="Sent to devices where notifications are on.">
                <Toggle label="Reviews" hint="When someone flags an entry or replies on a review." checked={settings.notifyReview} onChange={(notifyReview) => updateSettings({ notifyReview })} />
                <Toggle label="New shared reminders" hint="When someone adds a reminder for everyone." checked={settings.notifyReminder} onChange={(notifyReminder) => updateSettings({ notifyReminder })} />
                <Toggle label="New transactions" hint="When someone else adds an expense or income." checked={settings.notifyTransactions} onChange={(notifyTransactions) => updateSettings({ notifyTransactions })} />
                <Toggle label="Edited transactions" hint="When someone else changes an expense or income." checked={settings.notifyEdits} onChange={(notifyEdits) => updateSettings({ notifyEdits })} />
                <Toggle label="Sign-ins and sign-outs" hint="When someone signs in or taps Sign out. Automatic sign-outs after being idle aren't sent." checked={settings.notifySignIns} onChange={(notifySignIns) => updateSettings({ notifySignIns })} />
              </Group>
              <Group label="Reminders from your books" hint="These show on the bell and in your summary. Reminders you add always show.">
                {OPTIONAL_ALERTS.map((kind) => (
                  <Toggle
                    key={kind}
                    label={ALERT_LABELS[kind].label}
                    hint={ALERT_LABELS[kind].hint}
                    checked={!settings.hiddenAlerts.includes(kind)}
                    onChange={(on) => updateSettings({ hiddenAlerts: on ? settings.hiddenAlerts.filter((item) => item !== kind) : [...settings.hiddenAlerts, kind] })}
                  />
                ))}
              </Group>
              <Choice
                label="Show reminders and bills"
                value={settings.reminderLeadDays}
                options={REMINDER_LEAD_DAYS.map((id) => ({ id: id as number, label: `${id} days before` }))}
                onChange={(reminderLeadDays) => updateSettings({ reminderLeadDays })}
              />
            </div>
          </Panel>
      ) : null}

      <div className="settings-foot">
        <Button onClick={() => void resetAll()}>
          <Icon name="refresh" /> Reset all settings
        </Button>
      </div>
    </div>
  );
}
