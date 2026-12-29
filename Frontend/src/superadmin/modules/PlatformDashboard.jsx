/**
 * @file Platform Overview Dashboard — redesigned to match PaperFlow ERP executive UI.
 * All metrics fetched live from GET /api/v1/platform/dashboard.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshCw,
  Building2,
  CreditCard,
  Layers,
  Users,
  ShieldCheck,
  Calendar,
  TrendingUp,
  History,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { platformApi } from '../superAdminApi.js';
import { useSuperAdmin } from '../SuperAdminContext.jsx';
import { KpiCard, StatusText, Button } from '../../components/ui/Primitives.jsx';
import { formatDate } from '../../utils/calculations.js';

function GrowthTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="bg-white border border-[#DCE5E1] rounded-xl shadow-lg px-3.5 py-2 text-[13px]">
      <p className="font-bold text-[#0F1E36]">{label}</p>
      <p className="text-[#17523F] font-semibold mt-0.5">{payload[0].value} tenant(s)</p>
    </div>
  );
}

export function PlatformDashboard() {
  const { admin } = useSuperAdmin();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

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
  const growthData = (data?.monthly_tenant_growth || []).map((g) => ({
    period: g.period,
    tenants: Number(g.count || 0),
  }));

  return (
    <div className="space-y-6 animate-pf-in">
      {/* Compact Light Executive Control Center Header */}
      <section className="rounded-xl bg-gradient-to-br from-[#FFFFFF] via-[#F9FCFB] to-[#EEF5F2] border border-[#DCE5E1] px-5 py-4 shadow-[0_1px_6px_-2px_rgba(15,30,54,0.05)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-[#E8F4EE] border border-[#CBE2D7] text-[#1E5345] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <h2 className="text-[19px] sm:text-[21px] font-extrabold text-[#0F1E36] tracking-tight truncate">
                  Platform Overview
                </h2>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#E6F6EE] text-[#166534] border border-[#BCE3CE] text-[10.5px] font-bold tracking-wide">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] animate-pulse" />
                  LIVE
                </span>
                <span className="hidden sm:inline text-[12.5px] font-semibold text-slate-500 tabular-nums">
                  {clock.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className="text-[13px] text-slate-500 flex flex-wrap items-center gap-x-2">
                <span>Signed in as <strong className="text-[#174236]">{admin?.name || 'Platform Super Admin'}</strong></span>
                <span className="hidden sm:inline text-slate-300">·</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  {clock.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
                </span>
              </p>
            </div>
          </div>

          <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </section>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-[14px] font-medium text-red-700">
          {error}
        </div>
      )}

      {/* 4 Essential KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Total Tenants"
          value={k.total_tenants ?? '—'}
          subtext={`Active: ${k.active_tenants ?? 0} · Inactive/Suspended: ${k.inactive_or_suspended_tenants ?? 0}`}
          tone="accent"
          icon={Building2}
        />
        <KpiCard
          label="Active Subscriptions"
          value={k.active_subscriptions ?? '—'}
          subtext={`Expired: ${k.expired_subscriptions ?? 0}`}
          tone="info"
          icon={CreditCard}
        />
        <KpiCard
          label="Available SaaS Plans"
          value={k.available_plans ?? '—'}
          subtext="Configured pricing tiers"
          icon={Layers}
        />
        <KpiCard
          label="Total Platform Users"
          value={k.total_platform_users ?? '—'}
          subtext={`Tenants: ${k.total_tenant_users ?? 0} · Admins: ${k.total_super_admins ?? 0}`}
          icon={Users}
        />
      </section>

      {/* Growth Chart (Left) + Registrations & Subscriptions stacked (Right) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        <div className="bg-white rounded-xl border border-[#DCE5E1] p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,30,54,0.03)] flex flex-col">
          <div className="mb-4">
            <h3 className="text-[16.5px] font-bold text-[#0F1E36] flex items-center gap-2">
              <TrendingUp className="w-4.5 h-4.5 text-[#2F6F5E]" />
              Monthly Tenant Growth
            </h3>
            <p className="text-[13px] text-slate-500 mt-0.5">Live tenant registrations by month</p>
          </div>
          {growthData.length === 0 ? (
            <p className="text-[13.5px] text-slate-500 py-10 text-center">No registration history yet.</p>
          ) : (
            <div className="flex-1 min-h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={growthData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barSize={38}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8EFEC" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 12.5, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<GrowthTooltip />} cursor={{ fill: '#F3F7F5' }} />
                  <Bar dataKey="tenants" fill="#2F6F5E" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-5">
          <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E6ECE9] flex items-center justify-between">
              <div>
                <h3 className="text-[15.5px] font-bold text-[#0F1E36]">Recent Tenant Registrations</h3>
                <p className="text-[12px] text-slate-500">Latest onboarded workspaces</p>
              </div>
              <Building2 className="w-4 h-4 text-[#2F6F5E]" />
            </div>
            <div className="divide-y divide-[#EDF2F0]">
              {(data?.recent_tenants || []).length === 0 ? (
                <p className="px-5 py-6 text-center text-[13px] text-slate-500">No tenants registered yet.</p>
              ) : (
                data.recent_tenants.slice(0, 4).map((t) => (
                  <div key={t.tenant_id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#F7FAF8] transition-colors">
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-[#0F1E36] truncate">{t.business_name}</p>
                      <p className="text-[12px] text-slate-500 truncate">{t.tenant_id} · {t.email}</p>
                    </div>
                    <StatusText status={t.status} />
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden flex-1">
            <div className="px-5 py-3.5 border-b border-[#E6ECE9] flex items-center justify-between">
              <div>
                <h3 className="text-[15.5px] font-bold text-[#0F1E36]">Recent Subscription Activity</h3>
                <p className="text-[12px] text-slate-500">Plan assignments &amp; lifecycle updates</p>
              </div>
              <CreditCard className="w-4 h-4 text-sky-700" />
            </div>
            <div className="divide-y divide-[#EDF2F0]">
              {(data?.recent_subscriptions || []).length === 0 ? (
                <p className="px-5 py-6 text-center text-[13px] text-slate-500">No subscription activity yet.</p>
              ) : (
                data.recent_subscriptions.slice(0, 4).map((s) => (
                  <div key={s.subscription_id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#F7FAF8] transition-colors">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-bold text-[#0F1E36] font-mono">{s.subscription_id}</p>
                      <p className="text-[12px] text-slate-500">Tenant: {s.tenant_id} · Plan: {s.plan_id}</p>
                    </div>
                    <StatusText status={s.status} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Full-Width Platform Audit Activity Table */}
      <section className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6ECE9] flex items-center justify-between">
          <div>
            <h3 className="text-[16.5px] font-bold text-[#0F1E36]">Platform Audit Activity</h3>
            <p className="text-[12.5px] text-slate-500">All subscribed tenant users &amp; Super Admin events</p>
          </div>
          <History className="w-4.5 h-4.5 text-[#2F6F5E]" />
        </div>
        <div className="overflow-x-auto">
          {(data?.recent_audit_logs || []).length === 0 ? (
            <p className="px-5 py-10 text-center text-[13.5px] text-slate-500">No audit activity yet.</p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1]">
                  <th className="px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Event</th>
                  <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Source</th>
                  <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Actor</th>
                  <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Details</th>
                  <th className="px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2F0]">
                {data.recent_audit_logs.map((l) => {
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
                      <td className="px-4 py-3 text-[13px] text-slate-600">
                        {l.details}
                      </td>
                      <td className="px-5 py-3 text-[12.5px] font-medium text-slate-400 text-right whitespace-nowrap">
                        {formatDate(l.created_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
