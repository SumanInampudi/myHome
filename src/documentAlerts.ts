import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { api } from "./api";

export type DocumentAlert = { id: string; title: string; expiresOn: string; daysLeft: number };
type Alerts = { count: number; items: DocumentAlert[] };

const CHANGED = "evleaf:documents-changed";

export function documentsChanged() {
  window.dispatchEvent(new Event(CHANGED));
}

export function expiryText(daysLeft: number): string {
  if (daysLeft < 0) return daysLeft === -1 ? "Expired yesterday" : `Expired ${-daysLeft} days ago`;
  if (daysLeft === 0) return "Expires today";
  if (daysLeft === 1) return "Expires tomorrow";
  return `Expires in ${daysLeft} days`;
}

export function useDocumentAlerts(): Alerts {
  const { pathname } = useLocation();
  const [alerts, setAlerts] = useState<Alerts>({ count: 0, items: [] });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    window.addEventListener(CHANGED, bump);
    return () => window.removeEventListener(CHANGED, bump);
  }, []);

  useEffect(() => {
    let live = true;
    api<Alerts>("/api/documents/alerts")
      .then((result) => {
        if (live) setAlerts(result);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [pathname, tick]);

  return alerts;
}
