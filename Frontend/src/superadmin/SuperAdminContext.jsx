/**
 * @file Isolated authentication context for the Platform Super Admin portal (/sd).
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getPlatformToken, platformApi, setPlatformToken } from './superAdminApi.js';

const SuperAdminContext = createContext(null);

export function SuperAdminProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState([]);
  // In-memory only: tracks passwords just reset during this Super Admin session (cleared on logout/reload)
  const [sessionPasswords, setSessionPasswords] = useState({});

  const rememberSessionPassword = useCallback((userId, password) => {
    if (!userId || !password) return;
    setSessionPasswords((prev) => ({ ...prev, [userId]: password }));
  }, []);

  const toast = useCallback((message, type = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const hydrate = useCallback(async () => {
    if (!getPlatformToken()) {
      setAdmin(null);
      setLoading(false);
      return;
    }
    try {
      const res = await platformApi.get('/auth/me');
      setAdmin(res.data);
    } catch {
      setPlatformToken('');
      setAdmin(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const login = useCallback(async ({ email, password }) => {
    const res = await platformApi.post('/auth/login', { email, password });
    setPlatformToken(res.data.token);
    setAdmin(res.data.admin);
    toast('Welcome back to Platform Governance.');
    return res.data;
  }, [toast]);

  const logout = useCallback(async () => {
    try {
      await platformApi.post('/auth/logout');
    } catch {
      // always clear local session
    }
    setPlatformToken('');
    setAdmin(null);
    setSessionPasswords({});
    toast('Signed out.', 'info');
  }, [toast]);

  const value = useMemo(
    () => ({ admin, loading, login, logout, toasts, toast, dismissToast, sessionPasswords, rememberSessionPassword }),
    [admin, loading, login, logout, toasts, toast, dismissToast, sessionPasswords, rememberSessionPassword]
  );

  return <SuperAdminContext.Provider value={value}>{children}</SuperAdminContext.Provider>;
}

export function useSuperAdmin() {
  const ctx = useContext(SuperAdminContext);
  if (!ctx) throw new Error('useSuperAdmin must be used inside SuperAdminProvider');
  return ctx;
}
