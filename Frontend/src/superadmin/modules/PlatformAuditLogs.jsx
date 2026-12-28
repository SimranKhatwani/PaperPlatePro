/**
 * @file Immutable Platform Audit Logs (/sd/audit-logs).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { platformApi } from '../superAdminApi.js';
import { useSuperAdmin } from '../SuperAdminContext.jsx';
import { formatDate } from '../../utils/calculations.js';

export function PlatformAuditLogs() {
  const { toast } = useSuperAdmin();
  const [logs, setLogs] = useState([]);

  const load = useCallback(async () => {
    try {
      const res = await platformApi.get('/audit-logs');
      setLogs(res.data || []);
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={load} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg cursor-pointer"><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="text-left px-4 py-3">Timestamp</th>
              <th className="text-left px-4 py-3">Actor</th>
              <th className="text-left px-4 py-3">Action</th>
              <th className="text-left px-4 py-3">Target</th>
              <th className="text-left px-4 py-3">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((l) => (
              <tr key={l.log_id}>
                <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{formatDate(l.created_at)}</td>
                <td className="px-4 py-3 text-xs font-medium">{l.actor_email}</td>
                <td className="px-4 py-3 text-xs font-mono font-semibold text-[#0D9488]">{l.action}</td>
                <td className="px-4 py-3 text-xs">{l.target_type} · {l.target_id}</td>
                <td className="px-4 py-3 text-xs text-slate-600">{l.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
