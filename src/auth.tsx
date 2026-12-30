import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setUnauthorizedHandler } from "./api";
import { markSignedIn, wasIdle, watchIdle } from "./idle";
import { offerPushAfterSignIn, pushReady, pushSupport, pushTurnedOff } from "./notifications";
import { holdAutoPasskey, passkeyLogin, releaseAutoPasskey } from "./passkey";
import { startReminders } from "./reminders";
import { loadSettings } from "./settings";
import type { User } from "./types";

type AuthValue = {
  user: User | null;
  loading: boolean;
  expired: "idle" | "ended" | null;
  login: (email: string, password: string) => Promise<void>;
  loginWithPasskey: (choose?: boolean) => Promise<void>;
  register: (input: { name: string; email: string; password: string; signupCode: string }) => Promise<void>;
  logout: () => Promise<void>;
  setAvatar: (avatar: string | null) => void;
};

const AuthContext = createContext<AuthValue | null>(null);

function standalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [expired, setExpired] = useState<AuthValue["expired"]>(null);

  function signIn(next: User | null) {
    loadSettings(next?.id ?? null, next?.settings);
    startReminders(next?.id ?? null);
    setUser(next);
    if (next) {
      setExpired(null);
      releaseAutoPasskey();
    }
  }

  function expire() {
    setExpired("idle");
    signIn(null);
    api("/api/auth/logout", { method: "POST", body: JSON.stringify({ idle: true }) }).catch(() => undefined);
  }

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setExpired((current) => current ?? (wasIdle() ? "idle" : "ended"));
      signIn(null);
    });
    let cancel = false;
    api<{ user: User | null; expired?: boolean }>("/api/me")
      .then((data) => {
        if (cancel) return;
        if (data.expired) expire();
        else signIn(data.user);
      })
      .catch(() => {
        if (!cancel) signIn(null);
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
      setUnauthorizedHandler(null);
    };
  }, []);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let stopRetry = () => undefined as void;
    if (pushSupport() === "ready" && Notification.permission === "granted" && !pushTurnedOff()) {
      pushReady()
        .then((on) => {
          if (on) return;
          const retry = () => {
            document.removeEventListener("pointerdown", retry);
            pushReady().catch(() => undefined);
          };
          stopRetry = () => {
            document.removeEventListener("pointerdown", retry);
          };
          document.addEventListener("pointerdown", retry);
        })
        .catch(() => undefined);
    }
    const stopIdle = watchIdle(expire);
    return () => {
      stopRetry();
      stopIdle();
    };
  }, [userId]);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      loading,
      expired,
      async login(email, password) {
        const data = await api<{ user: User }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password, app: standalone() }),
        });
        markSignedIn();
        offerPushAfterSignIn();
        signIn(data.user);
      },
      async loginWithPasskey(choose) {
        const next = await passkeyLogin(choose);
        markSignedIn();
        offerPushAfterSignIn();
        signIn(next);
      },
      async register(input) {
        const data = await api<{ user: User }>("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({ ...input, app: standalone() }),
        });
        markSignedIn();
        offerPushAfterSignIn();
        signIn(data.user);
      },
      async logout() {
        try {
          await api("/api/auth/logout", { method: "POST", body: "{}" });
        } finally {
          setExpired(null);
          holdAutoPasskey();
          signIn(null);
        }
      },
      setAvatar(avatar) {
        setUser((current) => (current ? { ...current, avatar } : current));
      },
    }),
    [user, loading, expired],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("Auth is missing");
  return value;
}
