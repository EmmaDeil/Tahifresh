import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../api';

export type UserProfile = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  area: string;
  address: string;
};

type AuthResponse = { token: string; user: UserProfile };

type RegisterInput = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  area: string;
  address: string;
};

type AuthContextType = {
  user: UserProfile | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  updateAddress: (area: string, address: string) => Promise<void>;
  logout: () => Promise<void>;
};

const TOKEN_KEY = 'tahifresh-token';
const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem(TOKEN_KEY)));

  // Restore the session after a page refresh
  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return;
    api<{ user: UserProfile }>('/api/auth/me', {}, token)
      .then((r) => setUser(r.user))
      .catch((e: Error) => {
        // Only drop the token when the server says it is invalid, not when it is just unreachable
        if (e.message === 'Please log in.') localStorage.removeItem(TOKEN_KEY);
      })
      .finally(() => setLoading(false));
  }, []);

  const finish = useCallback((r: AuthResponse) => {
    localStorage.setItem(TOKEN_KEY, r.token);
    setUser(r.user);
  }, []);

  const login = useCallback(
    async (email: string, password: string) =>
      finish(await api<AuthResponse>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })),
    [finish]
  );

  const register = useCallback(
    async (input: RegisterInput) =>
      finish(await api<AuthResponse>('/api/auth/register', { method: 'POST', body: JSON.stringify(input) })),
    [finish]
  );

  const updateAddress = useCallback(async (area: string, address: string) => {
    const r = await api<{ user: UserProfile }>(
      '/api/auth/address',
      { method: 'PUT', body: JSON.stringify({ area, address }) },
      localStorage.getItem(TOKEN_KEY) || undefined
    );
    setUser(r.user);
  }, []);

  const logout = useCallback(async () => {
    const token = localStorage.getItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
    if (token) await api('/api/auth/logout', { method: 'POST' }, token).catch(() => {});
  }, []);

  const value = useMemo(
    () => ({ user, loading, isAuthenticated: !!user, login, register, updateAddress, logout }),
    [user, loading, login, register, updateAddress, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return context;
};
