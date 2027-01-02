/**
 * @file Authentication, RBAC permission, branch-scope, toast & confirm dialog context.
 * Backed strictly by /api/v1/auth/* — no localStorage mock database.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getStoredToken, setStoredToken } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeBranchId, setActiveBranchIdState] = useState(() => {
    try {
      return localStorage.getItem('paperflow_active_branch_id') || '';
    } catch {
      return '';
    }
  });
  const setActiveBranchId = useCallback((valOrFn) => {
    setActiveBranchIdState((prev) => {
      const next = typeof valOrFn === 'function' ? valOrFn(prev) : valOrFn;
      try {
        if (next) localStorage.setItem('paperflow_active_branch_id', next);
        else localStorage.removeItem('paperflow_active_branch_id');
      } catch { /* ignore */ }
      return next;
    });
  }, []);
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  // In-memory only: tracks passwords just created/reset during this session (cleared on logout/reload)
  const [sessionPasswords, setSessionPasswords] = useState({});

  const rememberSessionPassword = useCallback((userId, password) => {
    if (!userId || !password) return;
    setSessionPasswords((prev) => ({ ...prev, [userId]: password }));
  }, []);

  const toast = useCallback((message, type = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => {
      if (prev.some((t) => t.message === message && t.type === type)) {
        return prev;
      }
      return [...prev.slice(-3), { id, message, type }];
    });
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3600);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const askConfirm = useCallback(({ title, message, confirmLabel = 'Confirm', danger = false }) => {
    return new Promise((resolve) => {
      setConfirmState({
        title,
        message,
        confirmLabel,
        danger,
        onConfirm: () => {
          setConfirmState(null);
          resolve(true);
        },
        onCancel: () => {
          setConfirmState(null);
          resolve(false);
        },
      });
    });
  }, []);

  const pickDefaultBranchId = (branches = []) => {
    const main = branches.find((b) => /main/i.test(String(b.branch_name || '')));
    return main?.branch_id || branches[0]?.branch_id || '';
  };

  const hydrateSession = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setSession(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get('/auth/me');
      setSession(res.data);
      const branches = res.data?.accessible_branches || [];
      if (branches.length > 0) {
        setActiveBranchId((prev) =>
          prev && branches.some((b) => b.branch_id === prev) ? prev : pickDefaultBranchId(branches)
        );
      }
    } catch {
      setStoredToken('');
      setSession(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    hydrateSession();
  }, [hydrateSession]);

  const login = useCallback(async ({ tenant_id, email, password, rememberMe = true }) => {
    const res = await api.post('/auth/login', { tenant_id, email, password });
    setStoredToken(res.data.token, rememberMe);
    setSession({
      user: res.data.user,
      tenant: res.data.tenant,
      accessible_branches: res.data.accessible_branches || [],
      permissions: res.data.permissions || [],
    });
    const branches = res.data.accessible_branches || [];
    setActiveBranchId((prev) =>
      prev && branches.some((b) => b.branch_id === prev) ? prev : pickDefaultBranchId(branches)
    );
    toast('Signed in successfully.', 'success');
    return res.data;
  }, [toast]);

  const logout = useCallback(async ({ skipConfirm = false } = {}) => {
    if (!skipConfirm) {
      const ok = await askConfirm({
        title: 'Log out of PaperFlow ERP?',
        message: 'Are you sure you want to end your current session?',
        confirmLabel: 'Logout',
        danger: true,
      });
      if (!ok) return;
    }
    try {
      await api.post('/auth/logout');
    } catch {
      // clear local session even if request fails
    }
    setStoredToken('');
    setSession(null);
    setActiveBranchId('');
    setSessionPasswords({});
    toast('Logged out.', 'info');
  }, [askConfirm, toast]);

  const permissionSet = useMemo(
    () => new Set(session?.permissions || []),
    [session?.permissions]
  );

  const can = useCallback(
    (permission) => {
      if (!permission) return true;
      if (session?.user?.is_tenant_admin) return true;
      return permissionSet.has(permission);
    },
    [permissionSet, session?.user?.is_tenant_admin]
  );

  const canAny = useCallback(
    (permissions = []) => {
      if (!permissions.length) return true;
      if (session?.user?.is_tenant_admin) return true;
      return permissions.some((p) => permissionSet.has(p));
    },
    [permissionSet, session?.user?.is_tenant_admin]
  );

  const value = useMemo(
    () => ({
      session,
      user: session?.user || null,
      tenant: session?.tenant || null,
      branches: session?.accessible_branches || [],
      permissions: session?.permissions || [],
      activeBranchId,
      setActiveBranchId,
      loading,
      login,
      logout,
      refreshSession: hydrateSession,
      can,
      canAny,
      toasts,
      toast,
      dismissToast,
      confirmState,
      askConfirm,
      sessionPasswords,
      rememberSessionPassword,
    }),
    [session, activeBranchId, loading, login, logout, hydrateSession, can, canAny, toasts, toast, dismissToast, confirmState, askConfirm, sessionPasswords, rememberSessionPassword]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
