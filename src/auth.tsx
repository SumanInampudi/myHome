import { loadSettings } from "./settings";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setUnauthorizedHandler } from "./api";
import type { User } from "./types";

type AuthValue = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: { name: string; email: string; password: string; signupCode: string }) => Promise<void>;
  logout: () => Promise<void>;
  setAvatar: (avatar: string | null) => void;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  function signIn(next: User | null) {
    loadSettings(next?.id ?? null, next?.settings);
    setUser(next);
  }

  useEffect(() => {
    setUnauthorizedHandler(() => signIn(null));
    let cancel = false;
    api<{ user: User | null }>("/api/me")
      .then((data) => {
        if (!cancel) signIn(data.user);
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

  const value = useMemo<AuthValue>(
    () => ({
      user,
      loading,
      async login(email, password) {
        const data = await api<{ user: User }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        signIn(data.user);
      },
      async register(input) {
        const data = await api<{ user: User }>("/api/auth/register", {
          method: "POST",
          body: JSON.stringify(input),
        });
        signIn(data.user);
      },
      async logout() {
        try {
          await api("/api/auth/logout", { method: "POST", body: "{}" });
        } finally {
          signIn(null);
        }
      },
      setAvatar(avatar) {
        setUser((current) => (current ? { ...current, avatar } : current));
      },
    }),
    [user, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("Auth is missing");
  return value;
}
