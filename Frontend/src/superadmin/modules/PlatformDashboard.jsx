/**
 * @file Platform Overview Dashboard — all metrics fetched live from GET /api/v1/platform/dashboard.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { platformApi } from '../superAdminApi.js';
import { formatDate } from '../../utils/calculations.js';

function StatCard({ label, value, sub, accent = false }) {
  return (
    <div className={`bg-white rounded-xl border ${accent ? 'border-[#14B8A6]/40' : 'border-slate-200'} p-5 shadow-xs`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`text-2xl font-bold mt-1.5 ${accent ? 'text-[#0D9488]' : 'text-[#0B172A]'}`}>{value}</p>
      {sub && <p className="text-xs text-slate-500 mt-1">{sub}</p>}
    </div>
  );
}

export function PlatformDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await platformApi.get('/dashboard');
      setData(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const k = data?.kpis || {};

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-[#0B172A]">Platform Overview</h2>
          <p className="text-xs text-slate-500">Live SaaS governance metrics from MongoDB.</p>
        </div>
        <button type="button" onClick={load} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Tenants" value={k.total_tenants ?? '—'} sub={`Active: ${k.active_tenants ?? 0} · Inactive/Suspended: ${k.inactive_or_suspended_tenants ?? 0}`} accent />
        <StatCard label="Active Subscriptions" value={k.active_subscriptions ?? '—'} sub={`Expired: ${k.expired_subscriptions ?? 0}`} />
        <StatCard label="Available SaaS Plans" value={k.available_plans ?? '—'} />
        <StatCard label="Total Platform Users" value={k.total_platform_users ?? '—'} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="text-sm font-bold text-[#0B172A] mb-3">Monthly Tenant Growth</h3>
          {(data?.monthly_tenant_growth || []).length === 0 ? (
            <p className="text-xs text-slate-500">No registration history yet.</p>
          ) : (
            <div className="space-y-2">
              {data.monthly_tenant_growth.map((g) => (
                <div key={g.period} className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5">
                  <span className="font-mono text-slate-600">{g.period}</span>
                  <span className="font-bold text-[#0D9488]">{g.count} tenant(s)</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="text-sm font-bold text-[#0B172A] mb-3">Recent Tenant Registrations</h3>
          <div className="space-y-2">
            {(data?.recent_tenants || []).map((t) => (
              <div key={t.tenant_id} className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5">
                <div>
                  <p className="font-semibold text-[#0B172A]">{t.business_name}</p>
                  <p className="text-slate-500">{t.tenant_id} · {t.email}</p>
                </div>
                <span className={`px-2 py-0.5 rounded font-semibold ${t.status === 'ACTIVE' ? 'bg-teal-50 text-teal-700' : 'bg-amber-50 text-amber-700'}`}>{t.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="text-sm font-bold text-[#0B172A] mb-3">Recent Subscription Activity</h3>
          <div className="space-y-2">
            {(data?.recent_subscriptions || []).map((s) => (
              <div key={s.subscription_id} className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5">
                <div>
                  <p className="font-semibold text-[#0B172A]">{s.subscription_id}</p>
                  <p className="text-slate-500">Tenant: {s.tenant_id} · Plan: {s.plan_id}</p>
                </div>
                <span className="font-semibold text-slate-700">{s.status}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="text-sm font-bold text-[#0B172A] mb-3">Platform Audit Activity</h3>
          <div className="space-y-2">
            {(data?.recent_audit_logs || []).map((l) => (
              <div key={l.log_id} className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5">
                <div>
                  <p className="font-semibold text-[#0B172A]">{l.action} · {l.target_type}</p>
                  <p className="text-slate-500">{l.actor_email} — {l.details}</p>
                </div>
                <span className="text-slate-400 shrink-0">{formatDate(l.created_at)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
