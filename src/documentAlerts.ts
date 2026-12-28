import { useEffect, useState } from "react";
import { api } from "./api";

export type DocumentAlert = { id: string; title: string; expiresOn: string; daysLeft: number };
type Alerts = { count: number; items: DocumentAlert[] };

const CHANGED = "evleaf:documents-changed";
const EMPTY: Alerts = { count: 0, items: [] };

let cached: Alerts | null = null;
let pending: Promise<Alerts> | null = null;

export function documentsChanged() {
  cached = null;
  pending = null;
  window.dispatchEvent(new Event(CHANGED));
}

export function expiryText(daysLeft: number): string {
  if (daysLeft < 0) return daysLeft === -1 ? "Expired yesterday" : `Expired ${-daysLeft} days ago`;
  if (daysLeft === 0) return "Expires today";
  if (daysLeft === 1) return "Expires tomorrow";
  return `Expires in ${daysLeft} days`;
}

function loadAlerts(): Promise<Alerts> {
  if (cached) return Promise.resolve(cached);
  if (!pending) {
    pending = api<Alerts>("/api/documents/alerts")
      .then((result) => {
        cached = result;
        pending = null;
        return result;
      })
      .catch((error) => {
        pending = null;
        throw error;
      });
  }
  return pending;
}

export function useDocumentAlerts(): Alerts {
  const [alerts, setAlerts] = useState<Alerts>(cached ?? EMPTY);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    window.addEventListener(CHANGED, bump);
    return () => window.removeEventListener(CHANGED, bump);
  }, []);

  useEffect(() => {
    let live = true;
    loadAlerts()
      .then((result) => {
        if (live) setAlerts(result);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [tick]);

  return alerts;
}
