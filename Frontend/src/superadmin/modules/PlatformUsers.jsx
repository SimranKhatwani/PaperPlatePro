/**
 * @file Super Admin Platform Users (/sd/users).
 * Directory of all tenant user accounts across subscribed tenants.
 * Includes KPI summary cards, search/tenant/status filters, status controls, and Manage Password modal.
 * Never exposes bcrypt hashes or stores plaintext passwords in DB/localStorage.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  Eye,
  EyeOff,
  Search,
  Users,
  UserCheck,
  UserX,
  Building2,
  ShieldCheck,
  KeyRound,
  CheckCircle2,
  XCircle,
  Lock,
} from 'lucide-react';
import { platformApi } from '../superAdminApi.js';
import { useSuperAdmin } from '../SuperAdminContext.jsx';
import { Button, Field, Modal, PasswordInput, inputClass, selectClass } from '../../components/ui/Primitives.jsx';

function StatusPill({ status }) {
  const s = String(status || '').toUpperCase();
  if (s === 'ACTIVE') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#EAF6F0] text-[#17523F] border border-[#C0E1D2] text-[12px] font-semibold whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5" /> Active
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 text-[12px] font-semibold whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5" /> {s ? s.charAt(0) + s.slice(1).toLowerCase() : 'Inactive'}
    </span>
  );
}

export function PlatformUsers() {
  const { toast, sessionPasswords, rememberSessionPassword } = useSuperAdmin();
  const [tenantUsers, setTenantUsers] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [search, setSearch] = useState('');
  const [tenantFilter, setTenantFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);

  // Manage Password Modal state (persistent reveal via authorized backend AES-256-GCM endpoint)
  const [pwdUser, setPwdUser] = useState(null);
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [revealedPwd, setRevealedPwd] = useState(null);
  const [revealLoading, setRevealLoading] = useState(false);
  const [revealUnavailable, setRevealUnavailable] = useState(false);
  const [revealError, setRevealError] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tuRes, tRes] = await Promise.all([
        platformApi.get('/tenant-users'),
        platformApi.get('/tenants'),
      ]);
      setTenantUsers(tuRes.data || []);
      setTenants(tRes.data || []);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredTenantUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenantUsers.filter((u) => {
      if (tenantFilter !== 'ALL' && u.tenant_id !== tenantFilter) return false;
      if (statusFilter !== 'ALL' && String(u.status || '').toUpperCase() !== statusFilter) return false;
      if (!q) return true;
      return (
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.phone || '').toLowerCase().includes(q) ||
        String(u.tenant_name || '').toLowerCase().includes(q) ||
        String(u.tenant_id || '').toLowerCase().includes(q)
      );
    });
  }, [tenantUsers, search, tenantFilter, statusFilter]);

  const totalCount = tenantUsers.length;
  const activeCount = tenantUsers.filter((u) => u.status === 'ACTIVE').length;
  const inactiveCount = totalCount - activeCount;

  const openPasswordModal = (u) => {
    setPwdUser(u);
    setShowCurrentPwd(false);
    setRevealedPwd(null);
    setRevealUnavailable(false);
    setRevealError('');
    setNewPassword('');
  };

  const toggleRevealCurrent = async () => {
    if (!pwdUser) return;
    if (showCurrentPwd) {
      setShowCurrentPwd(false);
      return;
    }
    setRevealError('');
    setRevealUnavailable(false);
    setRevealLoading(true);
    try {
      const res = await platformApi.get(`/tenant-users/${pwdUser.user_id}/reveal-password`);
      if (res?.data?.has_recoverable_password && res.data.password) {
        setRevealedPwd(res.data.password);
        setShowCurrentPwd(true);
      } else {
        setRevealedPwd(null);
        setRevealUnavailable(true);
        setShowCurrentPwd(true);
      }
    } catch (err) {
      setRevealError(err.message || 'Unable to reveal password.');
      setShowCurrentPwd(false);
    } finally {
      setRevealLoading(false);
    }
  };

  const handleSaveNewPassword = async (e) => {
    e.preventDefault();
    if (!pwdUser || newPassword.length < 8) {
      toast('New password must be at least 8 characters.', 'error');
      return;
    }
    setSavingPwd(true);
    try {
      await platformApi.patch(`/tenant-users/${pwdUser.user_id}/password`, { password: newPassword });
      rememberSessionPassword(pwdUser.user_id, newPassword);
      toast(`Password updated for ${pwdUser.name}.`);
      setPwdUser(null);
      setNewPassword('');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSavingPwd(false);
    }
  };

  const toggleTenantUserStatus = async (u) => {
    const next = u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await platformApi.patch(`/tenant-users/${u.user_id}/status`, { status: next });
      toast(`${u.name} set to ${next}.`);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 animate-pf-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-[24px] font-extrabold text-[#0F1E36] tracking-tight">Platform Users</h2>
          <p className="text-[14px] text-slate-500 mt-0.5">
            Directory of all tenant user accounts across workspaces, role assignments, and account activation controls.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {/* 3 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-[#DCE5E1] p-5 flex items-center justify-between shadow-[0_1px_3px_rgba(15,30,54,0.03)]">
          <div>
            <p className="text-[12.5px] font-semibold text-slate-500">Total Users</p>
            <p className="mt-1 text-[28px] font-extrabold text-[#0F1E36] tabular-nums leading-tight">{totalCount}</p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-[#EAF4EF] text-[#1E5345] border border-[#CFE2DA] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-xl border border-[#DCE5E1] p-5 flex items-center justify-between shadow-[0_1px_3px_rgba(15,30,54,0.03)]">
          <div>
            <p className="text-[12.5px] font-semibold text-slate-500">Active Users</p>
            <p className="mt-1 text-[28px] font-extrabold text-[#17523F] tabular-nums leading-tight">{activeCount}</p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-[#E6F6EE] text-[#166534] border border-[#BCE3CE] flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-xl border border-[#DCE5E1] p-5 flex items-center justify-between shadow-[0_1px_3px_rgba(15,30,54,0.03)]">
          <div>
            <p className="text-[12.5px] font-semibold text-slate-500">Inactive Users</p>
            <p className="mt-1 text-[28px] font-extrabold text-amber-700 tabular-nums leading-tight">{inactiveCount}</p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
            <UserX className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white rounded-xl border border-[#DCE5E1] p-3.5 shadow-[0_1px_3px_rgba(15,30,54,0.03)] flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by user name, email, phone, or tenant..."
            className={`${inputClass} pl-10 py-2.5`}
          />
        </div>
        <select
          value={tenantFilter}
          onChange={(e) => setTenantFilter(e.target.value)}
          className={`${selectClass} md:w-56 py-2.5`}
        >
          <option value="ALL">All Tenants ({tenants.length})</option>
          {tenants.map((t) => (
            <option key={t.tenant_id} value={t.tenant_id}>
              {t.business_name} ({String(t.tenant_id).toUpperCase()})
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${selectClass} md:w-44 py-2.5`}
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
        <Button variant="primary" size="md" onClick={load}>
          Search
        </Button>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1]">
                <th className="px-5 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">User</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Email</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Associated Tenant</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Role / Branch</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Status</th>
                <th className="px-5 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2F0]">
              {filteredTenantUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center">
                    <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-[14.5px] font-semibold text-[#0F1E36]">
                      {loading ? 'Loading tenant users...' : 'No tenant users found'}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredTenantUsers.map((u) => {
                  const primaryRole = u.role_assignments_embedded?.[0];
                  return (
                    <tr key={u.user_id} className="hover:bg-[#F7FAF8] transition-colors">
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <p className="text-[14px] font-bold text-[#0F1E36]">{u.name}</p>
                        <p className="text-[12px] text-slate-500 tabular-nums">{u.phone || '—'}</p>
                      </td>
                      <td className="px-4 py-3.5 text-[13.5px] text-slate-600 whitespace-nowrap">
                        {u.email}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-[#2F6F5E] shrink-0" />
                          <div>
                            <p className="text-[13.5px] font-bold text-[#0F1E36]">{u.tenant_name}</p>
                            <p className="text-[11.5px] text-slate-400 font-mono">{String(u.tenant_id).toUpperCase()}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {primaryRole ? (
                          <div>
                            <p className="text-[13px] font-semibold text-[#0F1E36] inline-flex items-center gap-1">
                              <ShieldCheck className="w-3.5 h-3.5 text-[#2F6F5E]" />
                              {primaryRole.role_name}
                            </p>
                            <p className="text-[11.5px] text-slate-500">{primaryRole.branch_name || primaryRole.branch_scope}</p>
                          </div>
                        ) : (
                          <span className="text-[12.5px] text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusPill status={u.status} />
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openPasswordModal(u)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-semibold rounded-lg bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-[#2F6F5E]" /> Password
                          </button>
                          {u.status === 'ACTIVE' ? (
                            <button
                              type="button"
                              onClick={() => toggleTenantUserStatus(u)}
                              className="px-3 py-1.5 text-[12.5px] font-semibold rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              Deactivate
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => toggleTenantUserStatus(u)}
                              className="px-3 py-1.5 text-[12.5px] font-semibold rounded-lg bg-[#174236] hover:bg-[#1E5345] text-white transition-colors cursor-pointer whitespace-nowrap"
                            >
                              Activate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manage Password Modal */}
      <Modal
        open={Boolean(pwdUser)}
        onClose={() => setPwdUser(null)}
        title={`Manage Password — ${pwdUser?.name || ''}`}
        width="max-w-md"
      >
        {pwdUser && (
          <form onSubmit={handleSaveNewPassword} className="space-y-4" autoComplete="off">
            <div className="bg-[#F6F9F8] border border-[#DCE5E1] rounded-xl px-4 py-3">
              <p className="text-[14px] font-bold text-[#0F1E36]">{pwdUser.email}</p>
              <p className="text-[12.5px] text-slate-500 mt-0.5">
                Tenant: <strong className="text-slate-700">{pwdUser.tenant_name}</strong> ({String(pwdUser.tenant_id).toUpperCase()})
              </p>
            </div>

            <Field label="Current Password">
              <div className="relative">
                <input
                  type="text"
                  readOnly
                  value={
                    revealLoading
                      ? 'Loading...'
                      : showCurrentPwd && revealedPwd
                        ? revealedPwd
                        : '••••••••••••'
                  }
                  className={`${inputClass} pr-11 font-mono bg-white`}
                />
                <button
                  type="button"
                  disabled={revealLoading}
                  onClick={toggleRevealCurrent}
                  aria-label={showCurrentPwd ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-[#174236] hover:bg-[#EFF5F2] cursor-pointer disabled:opacity-50"
                >
                  {revealLoading ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : showCurrentPwd ? (
                    <Eye className="w-4.5 h-4.5" />
                  ) : (
                    <EyeOff className="w-4.5 h-4.5" />
                  )}
                </button>
              </div>
              {revealError && (
                <p className="mt-1.5 text-[12px] text-red-600 font-medium">{revealError}</p>
              )}
              {showCurrentPwd && revealUnavailable && !revealError && (
                <p className="mt-1.5 text-[12px] text-amber-700 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  No recoverable credential exists for this older account yet. Set a new password below once to enable recovery.
                </p>
              )}
            </Field>

            <Field label="New Password" required>
              <PasswordInput
                autoComplete="new-password"
                required
                minLength={8}
                placeholder="Enter new password (min 8 characters)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </Field>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E6ECE9]">
              <Button variant="secondary" type="button" onClick={() => setPwdUser(null)}>
                Cancel
              </Button>
              <Button variant="accent" type="submit" disabled={savingPwd}>
                {savingPwd ? 'Saving...' : 'Save New Password'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
