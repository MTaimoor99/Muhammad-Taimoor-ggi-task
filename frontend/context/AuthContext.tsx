"use client";

import {
  createContext,
  ReactNode,
  useContext,
  useSyncExternalStore,
} from "react";
import { login as loginRequest, AuthUser } from "@/lib/api";

interface AuthContextValue {
  token: string | null;
  user: AuthUser | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const STORAGE_KEY = "ggi-task.auth";

interface StoredAuth {
  token: string;
  user: AuthUser;
}

let cachedRaw: string | null = null;
let cachedSnapshot: StoredAuth | null = null;

function getSnapshot(): StoredAuth | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === cachedRaw) {
    return cachedSnapshot;
  }
  cachedRaw = raw;
  try {
    cachedSnapshot = raw ? (JSON.parse(raw) as StoredAuth) : null;
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    cachedSnapshot = null;
  }
  return cachedSnapshot;
}

function getServerSnapshot(): StoredAuth | null {
  return null;
}

const listeners = new Set<() => void>();

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function persist(value: StoredAuth | null) {
  if (value) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
  listeners.forEach((listener) => listener());
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const stored = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  async function login(email: string, password: string) {
    const result = await loginRequest(email, password);
    persist({ token: result.accessToken, user: result.user });
  }

  function logout() {
    persist(null);
  }

  return (
    <AuthContext.Provider
      value={{
        token: stored?.token ?? null,
        user: stored?.user ?? null,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
