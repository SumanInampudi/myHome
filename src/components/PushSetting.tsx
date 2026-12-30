import { useEffect, useState } from "react";
import { errorMessage } from "../api";
import { disablePush, enablePush, pushReady, pushSupport, pushTurnedOff, testPush } from "../notifications";
import { Banner, Button, Icon } from "./ui";

const HINTS = {
  ready: "Get your reminder summary and updates from other household members on this device.",
  install: "On iPhone, add My Pocket to your Home Screen from the Share menu, then open it from there to turn this on.",
  unsupported: "This browser does not support notifications.",
  blocked: "Notifications are blocked for My Pocket. Allow them in your browser or phone settings.",
};

export function PushSetting() {
  const [support, setSupport] = useState(pushSupport);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (support !== "ready") return;
    pushReady()
      .then(async (ready) => {
        if (ready || Notification.permission !== "granted" || pushTurnedOff()) {
          setOn(ready);
          return;
        }
        setOn(await pushReady().catch(() => false));
      })
      .catch(() => undefined);
  }, [support]);

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setNote("");
    setError("");
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err, fallback));
    } finally {
      setSupport(pushSupport());
      setBusy(false);
    }
  }

  function toggle() {
    void run(async () => {
      if (on) await disablePush();
      else await enablePush();
      setOn(!on);
    }, "Could not change notifications.");
  }

  return (
    <>
      <button type="button" role="switch" aria-checked={on} className="setting-toggle" disabled={busy || support !== "ready"} onClick={toggle}>
        <span>
          <b>Notifications on this device</b>
          <small>{HINTS[support]}</small>
        </span>
        <i aria-hidden="true" />
      </button>
      {on ? (
        <div>
          <Button
            size="small"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await testPush();
                setNote("Test notification sent.");
              }, "Could not send a test notification.")
            }
          >
            <Icon name="bell" /> Send a test
          </Button>
        </div>
      ) : null}
      {note ? <Banner tone="ok">{note}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
    </>
  );
}
