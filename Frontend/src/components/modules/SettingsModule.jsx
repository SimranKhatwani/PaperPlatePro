/**
 * @file Settings Module — Business Settings & Audit History (with resolved user names).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Eye, RefreshCw, Save } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, sanitizePhone, SectionTabs } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';

const SETTINGS_TABS = [
  { id: 'settings', label: 'Business Settings' },
  { id: 'audit', label: 'Audit History' },
];

export function SettingsModule() {
  const { can, toast } = useAuth();
  const [tab, setTab] = useState(can('settings:manage') ? 'settings' : 'audit');
  const [tenantForm, setTenantForm] = useState({ business_name: '', phone: '', GSTIN: '', PAN: '' });
  const [activePlan, setActivePlan] = useState(null);
  const [activeSubscription, setActiveSubscription] = useState(null);
  const [rows, setRows] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [viewAudit, setViewAudit] = useState(null);

  const userName = useCallback(
    (userId) => {
      if (!userId) return 'System';
      const u = users.find((x) => x.user_id === userId);
      if (u) return u.full_name || u.name || u.username || u.email || shortId(userId);
      return shortId(userId);
    },
    [users]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (tab === 'settings') {
        const res = await api.get('/tenants/me');
        const t = res.data?.tenant || {};
        setActivePlan(res.data?.plan || null);
        setActiveSubscription(res.data?.subscription || null);
        setTenantForm({
          business_name: t.business_name || '',
          phone: t.phone || '',
          GSTIN: t.GSTIN || '',
          PAN: t.PAN || '',
        });
      } else {
        const [aRes, uRes] = await Promise.all([
          api.get('/audit-logs', { params: { limit: 100 } }),
          api.get('/users', { params: { limit: 100 } }).catch(() => null),
        ]);
        setRows(extractItems(aRes));
        if (uRes) setUsers(extractItems(uRes));
      }
    } catch (err) {
      setError(err.message);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  const saveSettings = async (e) => {
    e.preventDefault();
    try {
      await api.put('/tenants/me', tenantForm);
      toast('Business settings updated.');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const auditColumns = [
    { key: 'created_at', label: 'Timestamp', render: (r) => formatDate(r.created_at) },
    { key: 'module', label: 'Module' },
    { key: 'action', label: 'Action' },
    {
      key: 'record_id',
      label: 'Record',
      render: (r) => (
        <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.record_id}>
          {shortId(r.record_id)}
        </span>
      ),
    },
    {
      key: 'user_id',
      label: 'User',
      render: (r) => (
        <span className="font-semibold text-[#0F1E36]" title={r.user_id || ''}>
          {userName(r.user_id)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <button
          type="button"
          onClick={() => setViewAudit(r)}
          className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer"
        >
          <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Manage business profile, tax details, and system audit history."
        actions={
          <Button variant="secondary" size="sm" onClick={load}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        }
      />

      <SectionTabs active={tab} onChange={setTab} tabs={SETTINGS_TABS} />

      {error && tab === 'settings' && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 text-[13px] font-semibold text-red-700">
          {error}
        </div>
      )}

      {tab === 'settings' && (
        <div className="space-y-4 max-w-xl">
          {/* Active Subscription Plan Summary */}
          <div className="bg-white border border-[#DCE5E1] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,30,54,0.03)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Current Active Plan</p>
              <p className="text-[18px] font-extrabold text-[#174236] mt-0.5">
                {activePlan?.plan_name || activePlan?.name || 'No Active Plan'}
              </p>
              {activeSubscription?.end_date && (
                <p className="text-[12px] text-slate-500 mt-0.5">
                  Valid till <strong className="text-slate-700">{formatDate(activeSubscription.end_date)}</strong>
                  {activeSubscription.payment_status ? ` · ${activeSubscription.payment_status}` : ''}
                </p>
              )}
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                activeSubscription?.status === 'ACTIVE'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {activeSubscription?.status || 'INACTIVE'}
            </span>
          </div>

          <form onSubmit={saveSettings} className="bg-white border border-[#DCE5E1] rounded-xl p-6 space-y-4 shadow-[0_1px_2px_rgba(15,30,54,0.03)]">
          <Field label="Business Name" required>
            <input
              className={inputClass}
              required
              value={tenantForm.business_name}
              onChange={(e) => setTenantForm({ ...tenantForm, business_name: e.target.value })}
            />
          </Field>
          <Field label="Phone" required>
            <input
              type="tel"
              maxLength={10}
              inputMode="numeric"
              className={inputClass}
              required
              value={tenantForm.phone}
              onChange={(e) => setTenantForm({ ...tenantForm, phone: sanitizePhone(e.target.value) })}
            />
          </Field>
          <Field label="GSTIN">
            <input
              className={inputClass}
              value={tenantForm.GSTIN}
              onChange={(e) => setTenantForm({ ...tenantForm, GSTIN: e.target.value.toUpperCase() })}
            />
          </Field>
          <Field label="PAN">
            <input
              className={inputClass}
              value={tenantForm.PAN}
              onChange={(e) => setTenantForm({ ...tenantForm, PAN: e.target.value.toUpperCase() })}
            />
          </Field>
            {can('settings:manage') && (
              <Button type="submit" variant="primary">
                <Save className="w-4 h-4" /> Save Settings
              </Button>
            )}
          </form>
        </div>
      )}

      {tab === 'audit' && (
        <LiveTable columns={auditColumns} rows={rows} loading={loading} error={error} onRefresh={load} />
      )}

      <Modal
        open={Boolean(viewAudit)}
        onClose={() => setViewAudit(null)}
        title={`Audit Entry — ${viewAudit ? shortId(viewAudit.record_id) : ''}`}
        width="max-w-lg"
      >
        {viewAudit && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-400">Timestamp</p>
                <p className="font-semibold text-slate-700 mt-0.5">{formatDate(viewAudit.created_at)}</p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-400">Module</p>
                <p className="font-bold text-[#0F1E36] mt-0.5">{viewAudit.module}</p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-400">Action</p>
                <p className="font-semibold text-[#17523F] mt-0.5">{viewAudit.action}</p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-400">User</p>
                <p className="font-semibold text-[#0F1E36] mt-0.5">{userName(viewAudit.user_id)}</p>
              </div>
              <div className="col-span-2">
                <p className="text-[11px] font-bold uppercase text-slate-400">Record ID</p>
                <p className="font-mono text-[#174236] mt-0.5 break-all">{viewAudit.record_id}</p>
              </div>
            </div>
            <div className="flex justify-end">
              <Button size="sm" variant="secondary" onClick={() => setViewAudit(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
