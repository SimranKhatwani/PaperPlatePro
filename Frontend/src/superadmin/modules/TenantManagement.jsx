/**
 * @file Super Admin Tenant Management (/sd/tenants).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { platformApi } from '../superAdminApi.js';
import { useSuperAdmin } from '../SuperAdminContext.jsx';
import { formatDate } from '../../utils/calculations.js';

export function TenantManagement() {
  const { toast } = useSuperAdmin();
  const [tenants, setTenants] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await platformApi.get('/tenants', { params: { search, status: statusFilter } });
      setTenants(res.data || []);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const setStatus = async (tenantId, status) => {
    try {
      await platformApi.patch(`/tenants/${tenantId}/status`, { status });
      toast(`Tenant status updated to ${status}.`);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tenants..." className="pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg" />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg">
            <option value="">All Status</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="INACTIVE">INACTIVE</option>
            <option value="SUSPENDED">SUSPENDED</option>
          </select>
        </div>
        <button type="button" onClick={load} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg cursor-pointer">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="text-left px-4 py-3">Tenant</th>
              <th className="text-left px-4 py-3">Plan / Subscription</th>
              <th className="text-left px-4 py-3">Branches</th>
              <th className="text-left px-4 py-3">Users</th>
              <th className="text-left px-4 py-3">Registered</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-left px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tenants.map((t) => (
              <tr key={t.tenant_id}>
                <td className="px-4 py-3">
                  <p className="font-semibold text-[#0B172A]">{t.business_name}</p>
                  <p className="text-xs text-slate-500">{t.tenant_id} · {t.email}</p>
                </td>
                <td className="px-4 py-3 text-xs">
                  {t.subscription ? `${t.subscription.plan_name} (${t.subscription.status})` : 'No Subscription'}
                </td>
                <td className="px-4 py-3 text-xs font-semibold">{t.branch_count}</td>
                <td className="px-4 py-3 text-xs font-semibold">{t.user_count}</td>
                <td className="px-4 py-3 text-xs text-slate-500">{formatDate(t.createdAt)}</td>
                <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded text-xs font-semibold ${t.status === 'ACTIVE' ? 'bg-teal-50 text-teal-700' : 'bg-amber-50 text-amber-700'}`}>{t.status}</span></td>
                <td className="px-4 py-3">
                  <div className="flex gap-1.5">
                    {t.status !== 'ACTIVE' && <button type="button" onClick={() => setStatus(t.tenant_id, 'ACTIVE')} className="px-2 py-1 text-xs rounded bg-[#14B8A6] text-white cursor-pointer">Activate</button>}
                    {t.status === 'ACTIVE' && <button type="button" onClick={() => setStatus(t.tenant_id, 'SUSPENDED')} className="px-2 py-1 text-xs rounded border border-red-200 text-red-600 cursor-pointer">Suspend</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
