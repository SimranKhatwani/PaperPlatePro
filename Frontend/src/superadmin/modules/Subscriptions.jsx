/**
 * @file Super Admin Platform Subscriptions (/sd/subscriptions).
 * Review subscription history, payment status sync, Assign Plan to Tenant modal,
 * Approve & Activate, Upgrade Plan, and Cancel actions.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshCw,
  ShieldCheck,
  ArrowUpCircle,
  CheckCircle2,
  XCircle,
  Clock,
  CreditCard,
} from 'lucide-react';
import { platformApi } from '../superAdminApi.js';
import { useSuperAdmin } from '../SuperAdminContext.jsx';
import { Button, Field, Modal, selectClass } from '../../components/ui/Primitives.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';

function StatusPill({ status }) {
  const s = String(status || '').toUpperCase();
  if (s === 'ACTIVE') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#EAF6F0] text-[#17523F] border border-[#C0E1D2] text-[12px] font-semibold whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5" /> Active
      </span>
    );
  }
  if (s === 'PENDING') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[12px] font-semibold whitespace-nowrap">
        <Clock className="w-3.5 h-3.5" /> Pending
      </span>
    );
  }
  const label = s ? s.charAt(0) + s.slice(1).toLowerCase() : 'Cancelled';
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 text-[12px] font-semibold whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5" /> {label}
    </span>
  );
}

export function Subscriptions() {
  const { toast } = useSuperAdmin();
  const [subs, setSubs] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [plans, setPlans] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(false);

  // Assign Plan to Tenant Modal
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({
    tenant_id: '',
    plan_id: '',
    status: 'ACTIVE',
    payment_status: 'PAID',
  });
  const [savingAssign, setSavingAssign] = useState(false);

  // Upgrade Plan Modal
  const [upgradeSub, setUpgradeSub] = useState(null);
  const [upgradeForm, setUpgradeForm] = useState({ plan_id: '', payment_status: 'PAID' });
  const [savingUpgrade, setSavingUpgrade] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, tRes, pRes] = await Promise.all([
        platformApi.get('/subscriptions', { params: { status: statusFilter || undefined } }),
        platformApi.get('/tenants'),
        platformApi.get('/plans'),
      ]);
      setSubs(sRes.data || []);
      setTenants(tRes.data || []);
      setPlans((pRes.data || []).filter((p) => p.status === 'ACTIVE'));
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openAssignModal = () => {
    setAssignForm({
      tenant_id: tenants[0]?.tenant_id || '',
      plan_id: plans[0]?.plan_id || '',
      status: 'ACTIVE',
      payment_status: 'PAID',
    });
    setAssignOpen(true);
  };

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    setSavingAssign(true);
    try {
      await platformApi.post('/subscriptions', assignForm);
      toast('Subscription assigned to tenant.');
      setAssignOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSavingAssign(false);
    }
  };

  const handlePaymentChange = async (subId, paymentStatus) => {
    try {
      await platformApi.patch(`/subscriptions/${subId}/payment`, { payment_status: paymentStatus });
      toast(`Payment status updated to ${paymentStatus}.`);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleStatusChange = async (subId, status, paymentStatus = undefined) => {
    try {
      await platformApi.patch(`/subscriptions/${subId}/status`, {
        status,
        ...(paymentStatus ? { payment_status: paymentStatus } : {}),
      });
      toast(`Subscription marked ${status}.`);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const openUpgradeModal = (s) => {
    setUpgradeSub(s);
    const alternate = plans.find((p) => p.plan_id !== s.plan_id) || plans[0];
    setUpgradeForm({ plan_id: alternate?.plan_id || '', payment_status: 'PAID' });
  };

  const handleUpgradeSubmit = async (e) => {
    e.preventDefault();
    if (!upgradeSub || !upgradeForm.plan_id) return;
    setSavingUpgrade(true);
    try {
      await platformApi.post(`/subscriptions/${upgradeSub.subscription_id}/upgrade`, upgradeForm);
      toast('Subscription plan upgraded.');
      setUpgradeSub(null);
      load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSavingUpgrade(false);
    }
  };

  return (
    <div className="space-y-5 animate-pf-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-[24px] font-extrabold text-[#0F1E36] tracking-tight">Platform Subscriptions</h2>
          <p className="text-[14px] text-slate-500 mt-0.5">
            Review tenant subscription history, edit payment statuses, approve requests, and assign or upgrade plans.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Button variant="accent" size="md" onClick={openAssignModal}>
            <ShieldCheck className="w-4 h-4" /> Assign Plan to Tenant
          </Button>
        </div>
      </div>

      {/* Status Filter */}
      <div className="flex items-center gap-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${selectClass} w-52 py-2.5 bg-white`}
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PENDING">Pending</option>
          <option value="EXPIRED">Expired</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      {/* Subscriptions Table */}
      <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1]">
                <th className="px-5 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Tenant</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Plan &amp; Quotas</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Period</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500 text-right">Amount</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Payment</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Status</th>
                <th className="px-5 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2F0]">
              {subs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center">
                    <CreditCard className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-[14.5px] font-semibold text-[#0F1E36]">
                      {loading ? 'Loading subscriptions...' : 'No subscriptions found'}
                    </p>
                  </td>
                </tr>
              ) : (
                subs.map((s) => (
                  <tr key={s.subscription_id} className="hover:bg-[#F7FAF8] transition-colors">
                    <td className="px-5 py-4 whitespace-nowrap">
                      <p className="text-[14px] font-bold text-[#0F1E36]">{s.tenant_name}</p>
                      <p className="text-[11.5px] text-slate-400 font-mono">{String(s.tenant_id).toUpperCase()}</p>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      <p className="text-[13.5px] font-bold text-[#0F1E36]">{s.plan_name}</p>
                      <p className="text-[12px] text-slate-500">
                        {s.branch_limit ?? '—'} branches · {s.user_limit ?? '—'} users
                      </p>
                    </td>
                    <td className="px-4 py-4 text-[13px] font-semibold text-slate-700 whitespace-nowrap">
                      {formatDate(s.start_date)} → {formatDate(s.end_date)}
                    </td>
                    <td className="px-4 py-4 text-[14px] font-bold text-[#0F1E36] text-right tabular-nums whitespace-nowrap">
                      {s.price != null ? formatINR(s.price) : '—'}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      <select
                        value={String(s.payment_status || 'PENDING').toUpperCase()}
                        onChange={(e) => handlePaymentChange(s.subscription_id, e.target.value)}
                        aria-label={`Payment status for ${s.tenant_name}`}
                        className="px-2.5 py-1 text-[12.5px] font-semibold rounded-lg border border-[#D4DFDA] bg-white text-[#0F1E36] hover:border-[#2F6F5E] focus:outline-none focus:border-[#2F6F5E] cursor-pointer"
                      >
                        <option value="PAID">Paid</option>
                        <option value="PENDING">Pending</option>
                        <option value="UNPAID">Unpaid</option>
                      </select>
                    </td>
                    <td className="px-4 py-4">
                      <StatusPill status={s.status} />
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-1.5">
                        {s.status === 'ACTIVE' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openUpgradeModal(s)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-[12.5px] font-semibold rounded-lg bg-[#174236] hover:bg-[#1E5345] text-white transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <ArrowUpCircle className="w-3.5 h-3.5" /> Upgrade
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStatusChange(s.subscription_id, 'CANCELLED')}
                              className="px-3 py-1.5 text-[12.5px] font-semibold rounded-lg bg-white text-red-600 hover:bg-red-50 border border-red-200 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                        {s.status !== 'ACTIVE' && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(s.subscription_id, 'ACTIVE', 'PAID')}
                            className="px-3 py-1.5 text-[12.5px] font-semibold rounded-lg bg-[#174236] hover:bg-[#1E5345] text-white transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Approve &amp; Activate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Assign Active Subscription to Tenant Modal (Image 2 style) */}
      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Assign Active Subscription to Tenant"
        width="max-w-md"
      >
        <form onSubmit={handleAssignSubmit} className="space-y-4">
          <Field label="Tenant" required>
            <select
              className={selectClass}
              required
              value={assignForm.tenant_id}
              onChange={(e) => setAssignForm({ ...assignForm, tenant_id: e.target.value })}
            >
              {tenants.map((t) => (
                <option key={t.tenant_id} value={t.tenant_id}>
                  {t.business_name} ({String(t.tenant_id).toUpperCase()})
                </option>
              ))}
            </select>
          </Field>

          <Field label="SaaS Plan" required>
            <select
              className={selectClass}
              required
              value={assignForm.plan_id}
              onChange={(e) => setAssignForm({ ...assignForm, plan_id: e.target.value })}
            >
              {plans.map((p) => (
                <option key={p.plan_id} value={p.plan_id}>
                  {p.plan_name} ({formatINR(p.price)} / {String(p.billing_cycle).toLowerCase()})
                </option>
              ))}
            </select>
          </Field>

          <div className="grid grid-cols-2 gap-3.5">
            <Field label="Payment Status">
              <select
                className={selectClass}
                value={assignForm.payment_status}
                onChange={(e) => setAssignForm({ ...assignForm, payment_status: e.target.value })}
              >
                <option value="PAID">Paid</option>
                <option value="PENDING">Pending</option>
                <option value="UNPAID">Unpaid</option>
              </select>
            </Field>
            <Field label="Subscription Status">
              <select
                className={selectClass}
                value={assignForm.status}
                onChange={(e) => setAssignForm({ ...assignForm, status: e.target.value })}
              >
                <option value="ACTIVE">Active</option>
                <option value="PENDING">Pending</option>
              </select>
            </Field>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E6ECE9]">
            <Button variant="secondary" type="button" onClick={() => setAssignOpen(false)}>
              Cancel
            </Button>
            <Button variant="accent" type="submit" disabled={savingAssign}>
              {savingAssign ? 'Activating...' : 'Activate Subscription'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Upgrade Plan Modal */}
      <Modal
        open={Boolean(upgradeSub)}
        onClose={() => setUpgradeSub(null)}
        title={`Upgrade Plan — ${upgradeSub?.tenant_name || ''}`}
        subtitle={`Current: ${upgradeSub?.plan_name || ''}`}
        width="max-w-md"
      >
        <form onSubmit={handleUpgradeSubmit} className="space-y-4">
          <Field label="Select New SaaS Plan" required>
            <select
              className={selectClass}
              required
              value={upgradeForm.plan_id}
              onChange={(e) => setUpgradeForm({ ...upgradeForm, plan_id: e.target.value })}
            >
              {plans.map((p) => (
                <option key={p.plan_id} value={p.plan_id}>
                  {p.plan_name} ({formatINR(p.price)} / {String(p.billing_cycle).toLowerCase()})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Payment Status">
            <select
              className={selectClass}
              value={upgradeForm.payment_status}
              onChange={(e) => setUpgradeForm({ ...upgradeForm, payment_status: e.target.value })}
            >
              <option value="PAID">Paid</option>
              <option value="PENDING">Pending</option>
              <option value="UNPAID">Unpaid</option>
            </select>
          </Field>
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E6ECE9]">
            <Button variant="secondary" type="button" onClick={() => setUpgradeSub(null)}>
              Cancel
            </Button>
            <Button variant="accent" type="submit" disabled={savingUpgrade}>
              {savingUpgrade ? 'Upgrading...' : 'Upgrade Plan'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
