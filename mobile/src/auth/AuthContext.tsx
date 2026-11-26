import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { ApiError, NetworkError, api, setSessionToken } from "../api/client";
import { realtime } from "../api/realtime";
import type { RegisterInput, TokenResponse, User } from "../api/types";
import { registerForPush, unregisterFromPush } from "../notifications";

const TOKEN_KEY = "fluorotwin.session_token";

export type AuthStatus = "loading" | "signed-out" | "signed-in" | "unreachable";

type AuthValue = {
  status: AuthStatus;
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  retry: () => void;
};

const AuthContext = createContext<AuthValue | null>(null);

async function readStoredToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

async function writeStoredToken(token: string | null): Promise<void> {
  try {
    if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    // Storage failure only means the user signs in again next launch.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [attempt, setAttempt] = useState(0);

  const startServices = useCallback((token: string) => {
    realtime.start(token);
    void registerForPush();
  }, []);

  const applySession = useCallback(
    async (session: TokenResponse) => {
      setSessionToken(session.access_token);
      await writeStoredToken(session.access_token);
      setUser(session.user);
      setStatus("signed-in");
      startServices(session.access_token);
    },
    [startServices],
  );

  const clearSession = useCallback(async () => {
    // Unregister the device while the token is still valid, then drop the socket.
    await unregisterFromPush();
    realtime.stop();
    setSessionToken(null);
    await writeStoredToken(null);
    setUser(null);
    setStatus("signed-out");
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setStatus("loading");
      const token = await readStoredToken();
      if (!token) {
        if (!cancelled) setStatus("signed-out");
        return;
      }
      setSessionToken(token);
      try {
        const me = await api<User>("/auth/me");
        if (!cancelled) {
          setUser(me);
          setStatus("signed-in");
          startServices(token);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          await clearSession();
        } else if (err instanceof NetworkError) {
          setStatus("unreachable");
        } else {
          await clearSession();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt, clearSession, startServices]);

  const login = useCallback(
    async (email: string, password: string) => {
      const session = await api<TokenResponse>("/auth/login", { body: { email, password } });
      await applySession(session);
    },
    [applySession],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const session = await api<TokenResponse>("/auth/register", { body: input });
      await applySession(session);
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    await clearSession();
  }, [clearSession]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const value = useMemo<AuthValue>(
    () => ({ status, user, login, register, logout, retry }),
    [status, user, login, register, logout, retry],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
