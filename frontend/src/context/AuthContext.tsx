import React, { createContext, useContext, useEffect, useState } from "react";
import { api, getStoredToken, setStoredToken } from "../api";
import type { User } from "../types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  aiMode: string;
  login: (email: string, password: string) => Promise<User>;
  registerStudent: (payload: {
    name: string;
    email: string;
    password: string;
    roll_number: string;
    class_name: "IOT A" | "IOT B";
  }) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiMode, setAiMode] = useState("stub");

  useEffect(() => {
    let mounted = true;
    const bootstrap = async () => {
      try {
        const h = await api.health();
        if (mounted) setAiMode(h.ai_mode);
      } catch {
        // backend may still be starting
      }
      if (!getStoredToken()) {
        // still try cookie session
        try {
          const me = await api.me();
          if (mounted) setUser(me);
        } catch {
          if (mounted) setUser(null);
        } finally {
          if (mounted) setLoading(false);
        }
        return;
      }
      try {
        const me = await api.me();
        if (mounted) setUser(me);
      } catch {
        setStoredToken(null);
        if (mounted) setUser(null);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    bootstrap();
    return () => {
      mounted = false;
    };
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api.login(email, password);
    setUser(res.user);
    return res.user;
  };

  const registerStudent = async (payload: {
    name: string;
    email: string;
    password: string;
    roll_number: string;
    class_name: "IOT A" | "IOT B";
  }) => {
    const res = await api.registerStudent(payload);
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    await api.logout();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, aiMode, login, registerStudent, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
