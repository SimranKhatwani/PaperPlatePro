/**
 * @file Super Admin Subscriptions (/sd/subscriptions).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { platformApi } from '../superAdminApi.js';
import { useSuperAdmin } from '../SuperAdminContext.jsx';
import { formatDate } from '../../utils/calculations.js';

export function Subscriptions() {
  const { toast } = useSuperAdmin();
  const [subs, setSubs] = useState([]);

  const load = useCallback(async () => {
    try {
      const res = await platformApi.get('/subscriptions');
      setSubs(res.data || []);
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const renew = async (id, months = 12) => {
    try {
      await platformApi.post(`/subscriptions/${id}/renew`, { months });
      toast(`Subscription renewed by ${months} months.`);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={load} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg cursor-pointer"><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="text-left px-4 py-3">Subscription ID</th>
              <th className="text-left px-4 py-3">Tenant</th>
              <th className="text-left px-4 py-3">Plan</th>
              <th className="text-left px-4 py-3">Start</th>
              <th className="text-left px-4 py-3">End</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-left px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {subs.map((s) => (
              <tr key={s.subscription_id}>
                <td className="px-4 py-3 font-mono text-xs">{s.subscription_id}</td>
                <td className="px-4 py-3 font-semibold">{s.tenant_name}</td>
                <td className="px-4 py-3 text-xs">{s.plan_name}</td>
                <td className="px-4 py-3 text-xs text-slate-500">{formatDate(s.start_date)}</td>
                <td className="px-4 py-3 text-xs text-slate-500">{formatDate(s.end_date)}</td>
                <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded text-xs font-semibold ${s.status === 'ACTIVE' ? 'bg-teal-50 text-teal-700' : 'bg-amber-50 text-amber-700'}`}>{s.status}</span></td>
                <td className="px-4 py-3">
                  <button type="button" onClick={() => renew(s.subscription_id, 12)} className="px-2.5 py-1 text-xs rounded bg-[#14B8A6] text-white cursor-pointer">Renew +12m</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
