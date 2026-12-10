"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  ReactNode,
} from "react";

export interface User {
  id: string;
  email: string;
  name: string;
  phone: string;
  status: string;
  kycVerified: boolean;
  kycPending: boolean;
  kycRejected?: boolean;
  profileComplete: boolean;
  roles: Array<{ role: string; branchId: string | null }>;
  primaryRole: string;
  primaryBranchId: string | null;
  branchIds?: string[];
  permissions: string[];
  profile?: {
    fullName: string | null;
    nik?: string | null;
    avatarUrl: string | null;
    isComplete: boolean;
  };
}

const STAFF_ROLES = new Set([
  "SUPER_ADMIN",
  "ADMIN",
  "STAFF",
  "APPRAISER",
  "CASHIER",
  "WAREHOUSE",
  "AUCTION_ADMIN",
  "ACCOUNTANT",
]);

interface AuthContextType {
  user: User | null;
  status: "loading" | "authenticated" | "unauthenticated";
  isStaff: boolean;
  hasRole: (role: string) => boolean;
  hasAnyRole: (roles: string[]) => boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<
    "loading" | "authenticated" | "unauthenticated"
  >("loading");

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/auth/me", {
        credentials: "include",
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
        setStatus("authenticated");
      } else {
        setUser(null);
        setStatus("unauthenticated");
      }
    } catch {
      setUser(null);
      setStatus("unauthenticated");
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/v1/auth/me", {
          credentials: "include",
          cache: "no-store",
        });
        if (!active) return;
        if (res.ok) {
          const data = await res.json();
          setUser(data.user);
          setStatus("authenticated");
        } else {
          setUser(null);
          setStatus("unauthenticated");
        }
      } catch {
        if (!active) return;
        setUser(null);
        setStatus("unauthenticated");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const login = async (email: string, password: string) => {
    const res = await fetch("/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      throw new Error(error.message || "Login gagal");
    }
    await refresh();
  };

  const logout = async () => {
    await fetch("/api/v1/auth/logout", {
      method: "POST",
      credentials: "include",
    }).catch(() => {});
    setUser(null);
    setStatus("unauthenticated");
  };

  const hasRole = useCallback(
    (role: string) => Boolean(user?.roles?.some((r) => r.role === role)),
    [user]
  );

  const hasAnyRole = useCallback(
    (roles: string[]) =>
      Boolean(user?.roles?.some((r) => roles.includes(r.role))),
    [user]
  );

  const isStaff = Boolean(
    user?.roles?.some((r) => STAFF_ROLES.has(r.role))
  );

  return (
    <AuthContext.Provider
      value={{ user, status, isStaff, hasRole, hasAnyRole, login, logout, refresh }}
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
