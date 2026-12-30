import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { formatDateTime, shiftISODate, todayISO } from "../format";
import { Icon } from "./ui";

type FeedItem = { id: string; actorName: string; title: string; link: string | null; at: string };

const leaveTimers = new Map<string, number>();

function seenKey(userId: string) {
  return `mypocket-home-seen:${userId}`;
}

export function SinceOpened() {
  const { user } = useAuth();
  const [items, setItems] = useState<FeedItem[]>([]);
  const [since, setSince] = useState("");

  useEffect(() => {
    if (!user) return;
    const key = seenKey(user.id);
    const pending = leaveTimers.get(key);
    if (pending) {
      window.clearTimeout(pending);
      leaveTimers.delete(key);
    }
    let previous = "";
    try {
      previous = localStorage.getItem(key) ?? "";
    } catch {
      previous = "";
    }
    setSince(previous);
    setItems([]);
    let live = true;
    if (previous) {
      const from = shiftISODate(todayISO(), -30);
      void api<{ items: FeedItem[] }>(`/api/activity?from=${from}&to=${todayISO()}`)
        .then((data) => {
          if (!live) return;
          setItems(data.items.filter((item) => item.at > previous && item.actorName !== user.name).slice(0, 4));
        })
        .catch(() => undefined);
    }
    return () => {
      live = false;
      const stamp = new Date().toISOString();
      const timer = window.setTimeout(() => {
        leaveTimers.delete(key);
        try {
          localStorage.setItem(key, stamp);
        } catch {
          /* The next visit can still start from now. */
        }
      }, 0);
      leaveTimers.set(key, timer);
    };
  }, [user]);

  if (!items.length) return null;
  return (
    <section className="home-since" aria-label="Since you last opened">
      <header>
        <h2>Since you last opened</h2>
        {since ? <small>{formatDateTime(since)}</small> : null}
      </header>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <Link to={item.link || "/books/search"}>
              <span>
                <b>{item.title}</b>
                <small>{item.actorName}</small>
              </span>
              <Icon name="next" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
