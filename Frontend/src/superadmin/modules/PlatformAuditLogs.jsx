/**
 * @file Immutable Platform Audit Logs (/sd/audit-logs).
 * Synced with Platform Overview Dashboard: shows both tenant user activities & Super Admin events.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, History } from 'lucide-react';
import { platformApi } from '../superAdminApi.js';
import { useSuperAdmin } from '../SuperAdminContext.jsx';
import { Button } from '../../components/ui/Primitives.jsx';
import { formatDate } from '../../utils/calculations.js';

export function PlatformAuditLogs() {
  const { toast } = useSuperAdmin();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await platformApi.get('/audit-logs');
      setLogs(res.data || []);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5 animate-pf-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-extrabold text-[#0F1E36] tracking-tight">Audit Logs</h2>
          <p className="text-[14px] text-slate-500">Unified activity trail across all subscribed tenant users and Platform Super Admins.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1]">
                <th className="px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Event</th>
                <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Source</th>
                <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Actor</th>
                <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Details</th>
                <th className="px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2F0]">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center">
                    <History className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-[14.5px] font-semibold text-[#0F1E36]">
                      {loading ? 'Loading audit logs...' : 'No audit logs found'}
                    </p>
                  </td>
                </tr>
              ) : (
                logs.map((l) => {
                  const isTenantUser = l.source === 'TENANT_USER';
                  return (
                    <tr key={l.log_id} className="hover:bg-[#F7FAF8] transition-colors">
                      <td className="px-5 py-3 text-[13.5px] font-bold text-[#0F1E36] whitespace-nowrap">
                        {l.action} · {l.target_type || l.module}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            isTenantUser
                              ? 'bg-[#EAF5F0] text-[#17523F] border-[#C6E2D6]'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {isTenantUser ? 'Tenant User' : 'Platform Admin'}
                        </span>
                        {isTenantUser && l.tenant_name && (
                          <p className="mt-1 text-[12px] font-semibold text-[#174236]">{l.tenant_name}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="text-[13px] font-semibold text-[#0F1E36]">{l.actor_name || '—'}</p>
                        <p className="text-[12px] text-slate-500">{l.actor_email || ''}</p>
                      </td>
                      <td className="px-4 py-3 text-[13px] text-slate-600">{l.details}</td>
                      <td className="px-5 py-3 text-[12.5px] font-medium text-slate-400 text-right whitespace-nowrap">
                        {formatDate(l.created_at)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
