/**
 * @file Super Admin Platform Users (/sd/users).
 * Displays ALL users across all subscribed tenants plus Platform Super Admins.
 * Never exposes passwords or password hashes.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Eye, EyeOff, Search, Users, ShieldCheck } from 'lucide-react';
import { platformApi } from '../superAdminApi.js';
import { useSuperAdmin } from '../SuperAdminContext.jsx';
import { Button, SectionTabs, StatusText, inputClass, selectClass } from '../../components/ui/Primitives.jsx';
import { formatDate } from '../../utils/calculations.js';

export function PlatformUsers() {
  const { admin, toast } = useSuperAdmin();
  const [tab, setTab] = useState('tenant-users');
  const [tenantUsers, setTenantUsers] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [search, setSearch] = useState('');
  const [tenantFilter, setTenantFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tuRes, saRes, tRes] = await Promise.all([
        platformApi.get('/tenant-users'),
        platformApi.get('/users'),
        platformApi.get('/tenants'),
      ]);
      setTenantUsers(tuRes.data || []);
      setAdmins(saRes.data || []);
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
      if (!q) return true;
      return (
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.phone || '').toLowerCase().includes(q) ||
        String(u.tenant_name || '').toLowerCase().includes(q) ||
        String(u.tenant_id || '').toLowerCase().includes(q)
      );
    });
  }, [tenantUsers, search, tenantFilter]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await platformApi.post('/users', form);
      toast('Platform admin created.');
      setForm({ name: '', email: '', password: '' });
      setShowCreate(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const toggleStatus = async (u) => {
    const next = u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await platformApi.patch(`/users/${u.super_admin_id}/status`, { status: next });
      toast(`Status updated to ${next}.`);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5 animate-pf-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-extrabold text-[#0F1E36] tracking-tight">Platform Users</h2>
          <p className="text-[14px] text-slate-500">All users across subscribed tenants and platform Super Admin accounts.</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          {tab === 'admins' && (
            <Button variant="accent" size="sm" onClick={() => setShowCreate((v) => !v)}>
              <Plus className="w-3.5 h-3.5" /> Add Platform Admin
            </Button>
          )}
        </div>
      </div>

      <SectionTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'tenant-users', label: 'All Tenant Users', count: tenantUsers.length },
          { id: 'admins', label: 'Platform Super Admins', count: admins.length },
        ]}
      />

      {tab === 'tenant-users' && (
        <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6ECE9] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FAFDFB]">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, phone, or tenant..."
                className={`${inputClass} pl-10 py-2 text-[14px]`}
              />
            </div>
            <div className="w-full sm:w-64">
              <select
                value={tenantFilter}
                onChange={(e) => setTenantFilter(e.target.value)}
                className={`${selectClass} py-2 text-[14px]`}
              >
                <option value="ALL">All Tenants ({tenants.length})</option>
                {tenants.map((t) => (
                  <option key={t.tenant_id} value={t.tenant_id}>
                    {t.business_name} ({t.tenant_id})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1]">
                  <th className="px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-slate-500">User</th>
                  <th className="px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-slate-500">Tenant</th>
                  <th className="px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-slate-500">Phone</th>
                  <th className="px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-slate-500">Roles</th>
                  <th className="px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-slate-500">Created</th>
                  <th className="px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-slate-500">Status</th>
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
                  filteredTenantUsers.map((u) => (
                    <tr key={u.user_id} className="hover:bg-[#F7FAF8] transition-colors">
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <p className="text-[14px] font-bold text-[#0F1E36]">{u.name}</p>
                        <p className="text-[12.5px] text-slate-500">{u.email}</p>
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <p className="text-[13.5px] font-semibold text-[#174236]">{u.tenant_name}</p>
                        <p className="text-[12px] text-slate-400 font-mono">{u.tenant_id}</p>
                      </td>
                      <td className="px-5 py-3.5 text-[13.5px] text-slate-700 tabular-nums whitespace-nowrap">
                        {u.phone || '—'}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap gap-1">
                          {(u.role_assignments_embedded || []).length === 0 ? (
                            <span className="text-[12.5px] text-slate-400">—</span>
                          ) : (
                            u.role_assignments_embedded.map((ra, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded-md bg-[#EEF5F2] text-[#174236] border border-[#CFE2DA] text-[11.5px] font-semibold whitespace-nowrap"
                              >
                                {ra.role_name}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-[13px] text-slate-500 whitespace-nowrap">
                        {u.createdAt ? formatDate(u.createdAt) : '—'}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusText status={u.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'admins' && (
        <div className="space-y-4">
          {showCreate && (
            <form onSubmit={handleCreate} className="bg-white border border-[#DCE5E1] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3.5 items-end shadow-xs">
              <div>
                <label className="block text-[13px] font-semibold text-slate-700 mb-1">Name</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label className="block text-[13px] font-semibold text-slate-700 mb-1">Email</label>
                <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label className="block text-[13px] font-semibold text-slate-700 mb-1">Password (min 10)</label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    minLength={10}
                    required
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className={`${inputClass} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#174236] cursor-pointer"
                  >
                    {showPass ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <Button type="submit" variant="accent" size="md">Create Admin</Button>
            </form>
          )}

          <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1]">
                  <th className="px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-slate-500">Admin</th>
                  <th className="px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-slate-500">ID</th>
                  <th className="px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-slate-500">Last Login</th>
                  <th className="px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-slate-500">Status</th>
                  <th className="px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-slate-500">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2F0]">
                {admins.map((u) => (
                  <tr key={u.super_admin_id} className="hover:bg-[#F7FAF8] transition-colors">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="text-[14px] font-bold text-[#0F1E36] flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#2F6F5E]" /> {u.name}
                      </p>
                      <p className="text-[12.5px] text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-[12.5px] text-slate-500">{u.super_admin_id}</td>
                    <td className="px-5 py-3.5 text-[13px] text-slate-500">{u.last_login_at ? formatDate(u.last_login_at) : 'Never'}</td>
                    <td className="px-5 py-3.5"><StatusText status={u.status} /></td>
                    <td className="px-5 py-3.5">
                      {u.super_admin_id !== admin?.super_admin_id && (
                        <Button size="sm" variant={u.status === 'ACTIVE' ? 'dangerOutline' : 'accent'} onClick={() => toggleStatus(u)}>
                          {u.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
