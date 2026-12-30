import { useState } from "react";
import { PersonName } from "../components/Avatar";
import { api, errorMessage } from "../api";
import { useAuth } from "../auth";
import { askConfirm } from "../confirm";
import { Banner, Boot, Button, Icon, PageHeader, useTitle } from "../components/ui";
import { formatDateTime } from "../format";
import { useLoad } from "../useLoad";

type SignIn = {
  id: string;
  device: string;
  browser: string;
  kind: "phone" | "tablet" | "desktop";
  place: string;
  signedInAt: string;
  lastActiveAt: string;
  active: boolean;
  current: boolean;
  endedHow: "signed_out" | "idle" | "forced" | null;
  endedBy: string | null;
};

type LoginPerson = {
  id: string;
  name: string;
  lastLoginAt: string | null;
  signedIn: boolean;
  devices?: SignIn[] | null;
};

const shortFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
const short = (iso: string) => shortFormat.format(new Date(iso));

function statusOf(item: SignIn): string {
  if (item.active) return item.current ? "This device" : "Active";
  if (item.endedHow === "forced") return item.endedBy ? `Signed out by ${item.endedBy}` : "Signed out remotely";
  if (item.endedHow === "signed_out") return "Signed out";
  return "Timed out";
}

function DeviceIcon({ kind }: { kind: SignIn["kind"] }) {
  return (
    <span className="device-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {kind === "desktop" ? <path d="M4 5h16v11H4zM9 20h6M12 16v4" /> : kind === "tablet" ? <path d="M5 3h14v18H5zM11 18h2" /> : <path d="M8 2h8a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2" />}
      </svg>
    </span>
  );
}

export function Logins() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useLoad(() => api<{ people: LoginPerson[] }>("/api/logins"));
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  useTitle("Signed-in devices · My Pocket");

  if (loading) return <Boot inline label="Loading devices…" />;
  if (error || !data) {
    return (
      <div className="page">
        <Banner tone="error">{error || "Could not load devices."}</Banner>
        <Button onClick={() => void reload()}>
          <Icon name="refresh" /> Try again
        </Button>
      </div>
    );
  }

  async function signOut(person: LoginPerson, item?: SignIn) {
    const ok = await askConfirm({
      title: item ? "Sign out this device" : "Sign out other devices",
      message: item ? `Sign this account out of ${item.device} (${item.browser})?` : "Sign out of every other device?",
      confirmLabel: "Sign out",
      danger: true,
    });
    if (!ok) return;
    setBusy(item?.id ?? person.id);
    setNote(null);
    try {
      await api("/api/logins/sign-out", { method: "POST", body: JSON.stringify({ userId: person.id, sessionId: item?.id }) });
      setNote({ tone: "ok", text: item ? `Signed out ${item.device}.` : "Signed out of your other devices." });
      await reload({ silent: true });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err, "Could not sign out that device.") });
    } finally {
      setBusy(null);
    }
  }

  const row = (person: LoginPerson, item: SignIn) => (
    <li key={item.id} className={item.active ? "device-row on" : "device-row"}>
      <DeviceIcon kind={item.kind} />
      <div>
        <strong>{item.device} · {item.browser}</strong>
        <small>{[item.place, `Signed in ${short(item.signedInAt)}`].filter(Boolean).join(" · ")}</small>
        <small>{item.active ? `${statusOf(item)} · last active ${short(item.lastActiveAt)}` : statusOf(item)}</small>
      </div>
      {item.active && !item.current && person.id === user?.id ? (
        <Button size="small" tone="danger" disabled={busy != null} onClick={() => void signOut(person, item)} aria-label={`Sign out ${item.device}`}>
          {busy === item.id ? "Signing out…" : "Sign out"}
        </Button>
      ) : null}
    </li>
  );

  return (
    <div className="page">
      <PageHeader
        back="/books/settings"
        title="Signed-in devices"
        lede="See who is signed in. You can sign out your own phones and computers."
        action={
          <Button size="small" onClick={() => void reload({ silent: true })}>
            <Icon name="refresh" /> Refresh
          </Button>
        }
      />
      {note ? <Banner tone={note.tone}>{note.text}</Banner> : null}
      <ul className="login-list">
        {data.people.map((person) => {
          const devices = person.devices ?? null;
          const active = devices?.filter((d) => d.active) ?? [];
          const past = devices?.filter((d) => !d.active) ?? [];
          const others = active.filter((d) => !d.current);
          const shown = open.has(person.id);
          const mine = person.id === user?.id;
          return (
            <li key={person.id} className="login-person">
              <div className="login-head">
                <span>
                  <strong>
                    {person.signedIn ? <i className="login-dot" aria-hidden="true" /> : null}
                    <PersonName name={person.name} id={person.id} />
                  </strong>
                  <small className="login-when">{person.lastLoginAt ? `${person.signedIn ? "Signed in" : "Last signed in"} ${formatDateTime(person.lastLoginAt)}` : "No login recorded yet"}</small>
                </span>
                <b className={person.signedIn ? "on" : undefined}>{person.signedIn ? "Signed in now" : "Signed out"}</b>
              </div>
              {mine && devices ? (
                <div className="device-list">
                  {active.length ? <ul>{active.map((d) => row(person, d))}</ul> : null}
                  {person.signedIn && !active.length ? <small>This sign-in happened before devices were recorded.</small> : null}
                  {!devices.length && !person.signedIn ? <small>Devices appear here after the next sign-in.</small> : null}
                  <div className="device-actions">
                    {past.length ? (
                      <button
                        type="button"
                        className="device-toggle"
                        aria-expanded={shown}
                        onClick={() => setOpen((current) => {
                          const next = new Set(current);
                          if (!next.delete(person.id)) next.add(person.id);
                          return next;
                        })}
                      >
                        {shown ? "Hide earlier sign-ins" : `Show earlier sign-ins (${past.length})`}
                      </button>
                    ) : null}
                    {person.signedIn && others.length ? (
                      <Button size="small" tone="danger" disabled={busy != null} onClick={() => void signOut(person)}>
                        <Icon name="signout" /> Sign out other devices
                      </Button>
                    ) : null}
                  </div>
                  {shown && past.length ? <ul>{past.map((d) => row(person, d))}</ul> : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
