/**
 * @file Super Admin Tenant Management (/sd/tenants).
 * Inspired by clean enterprise governance views: Organization/Owner list + full Inspect detail view.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Search,
  Eye,
  ArrowLeft,
  Building2,
  GitBranch,
  Users,
  CreditCard,
  CheckCircle2,
  XCircle,
  PauseCircle,
} from 'lucide-react';
import { platformApi } from '../superAdminApi.js';
import { useSuperAdmin } from '../SuperAdminContext.jsx';
import { Button, Field, Modal, PasswordInput, sanitizePhone, StatusText, inputClass, selectClass } from '../../components/ui/Primitives.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';

const INDIAN_STATES = [
  '01 - Jammu & Kashmir', '02 - Himachal Pradesh', '03 - Punjab', '04 - Chandigarh',
  '05 - Uttarakhand', '06 - Haryana', '07 - Delhi', '08 - Rajasthan',
  '09 - Uttar Pradesh', '10 - Bihar', '11 - Sikkim', '12 - Arunachal Pradesh',
  '13 - Nagaland', '14 - Manipur', '15 - Mizoram', '16 - Tripura',
  '17 - Meghalaya', '18 - Assam', '19 - West Bengal', '20 - Jharkhand',
  '21 - Odisha', '22 - Chhattisgarh', '23 - Madhya Pradesh', '24 - Gujarat',
  '26 - Dadra & Nagar Haveli', '27 - Maharashtra', '29 - Karnataka', '30 - Goa',
  '32 - Kerala', '33 - Tamil Nadu', '34 - Puducherry', '36 - Telangana', '37 - Andhra Pradesh',
];

const INITIAL_ONBOARD_FORM = {
  tenant_id: '',
  business_name: '',
  owner_name: '',
  email: '',
  phone: '',
  password: '',
  branch_code: 'HQ',
  branch_name: 'Head Office',
  city: '',
  state: '08 - Rajasthan',
  GSTIN: '',
  PAN: '',
  plan_id: '',
  payment_status: 'PAID',
};

function StatusPill({ status }) {
  const s = String(status || '').toUpperCase();
  if (s === 'ACTIVE') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#EAF6F0] text-[#17523F] border border-[#C0E1D2] text-[12px] font-semibold whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5" /> Active
      </span>
    );
  }
  if (s === 'SUSPENDED') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[12px] font-semibold whitespace-nowrap">
        <PauseCircle className="w-3.5 h-3.5" /> Suspended
      </span>
    );
  }
  if (s === 'CANCELLED' || s === 'EXPIRED' || s === 'INACTIVE') {
    const label = s.charAt(0) + s.slice(1).toLowerCase();
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 text-[12px] font-semibold whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5" /> {label}
      </span>
    );
  }
  return <StatusText status={status} />;
}

export function TenantManagement() {
  const { toast } = useSuperAdmin();
  const [tenants, setTenants] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const [inspectId, setInspectId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [onboardOpen, setOnboardOpen] = useState(false);
  const [onboardForm, setOnboardForm] = useState(INITIAL_ONBOARD_FORM);
  const [plans, setPlans] = useState([]);
  const [creating, setCreating] = useState(false);

  const openOnboard = async () => {
    setOnboardForm(INITIAL_ONBOARD_FORM);
    setOnboardOpen(true);
    try {
      const res = await platformApi.get('/plans');
      setPlans((res.data || []).filter((p) => p.status === 'ACTIVE'));
    } catch {
      setPlans([]);
    }
  };

  const handleOnboardSubmit = async (e) => {
    e.preventDefault();
    const cleanPhone = sanitizePhone(onboardForm.phone);
    if (cleanPhone.length !== 10) {
      toast('Phone number must be exactly 10 digits.', 'error');
      return;
    }
    setCreating(true);
    try {
      await platformApi.post('/tenants', {
        ...onboardForm,
        tenant_id: onboardForm.tenant_id.trim().toLowerCase(),
        business_name: onboardForm.business_name.trim(),
        owner_name: onboardForm.owner_name.trim(),
        email: onboardForm.email.trim(),
        phone: cleanPhone,
        branch_code: onboardForm.branch_code.trim().toUpperCase(),
        branch_name: onboardForm.branch_name.trim(),
        city: onboardForm.city.trim(),
        GSTIN: onboardForm.GSTIN.trim().toUpperCase(),
        PAN: onboardForm.PAN.trim().toUpperCase(),
        plan_id: onboardForm.plan_id || undefined,
        payment_status: onboardForm.plan_id ? onboardForm.payment_status : undefined,
      });
      toast('Tenant workspace created successfully.');
      setOnboardOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setCreating(false);
    }
  };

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

  const openInspect = useCallback(async (tenantId) => {
    setInspectId(tenantId);
    setDetailLoading(true);
    try {
      const res = await platformApi.get(`/tenants/${tenantId}`);
      setDetail(res.data);
    } catch (err) {
      toast(err.message, 'error');
      setInspectId(null);
    } finally {
      setDetailLoading(false);
    }
  }, [toast]);

  const setStatus = async (tenantId, status) => {
    try {
      await platformApi.patch(`/tenants/${tenantId}/status`, { status });
      toast(`Tenant status updated to ${status}.`);
      load();
      if (inspectId === tenantId) {
        openInspect(tenantId);
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // ---------------- Inspect Detail View (Image 2 style) ----------------
  if (inspectId) {
    const t = detail?.tenant;
    const branches = detail?.branches || [];
    const users = detail?.users || [];
    const subscriptions = detail?.subscriptions || [];

    return (
      <div className="space-y-5 animate-pf-in">
        <button
          type="button"
          onClick={() => { setInspectId(null); setDetail(null); }}
          className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#1E5345] hover:text-[#174236] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Tenants
        </button>

        {detailLoading || !t ? (
          <div className="bg-white rounded-xl border border-[#DCE5E1] p-12 text-center text-[14px] text-slate-500">
            Loading tenant details...
          </div>
        ) : (
          <>
            {/* Top Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-[24px] sm:text-[28px] font-extrabold text-[#0F1E36] tracking-tight leading-tight">
                  {t.business_name}{' '}
                  <span className="text-[#2F6F5E] font-bold">({String(t.tenant_id).toUpperCase()})</span>
                </h2>
                <p className="mt-1 text-[14px] text-slate-500">
                  Owner: <strong className="text-slate-700">{t.owner_name || '—'}</strong> · {t.owner_email || t.email}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <StatusPill status={t.status} />
                {t.status !== 'ACTIVE' && (
                  <Button variant="accent" size="sm" onClick={() => setStatus(t.tenant_id, 'ACTIVE')}>
                    Activate
                  </Button>
                )}
                {t.status !== 'SUSPENDED' && (
                  <button
                    type="button"
                    onClick={() => setStatus(t.tenant_id, 'SUSPENDED')}
                    className="px-3.5 py-2 rounded-lg text-[13.5px] font-semibold bg-amber-500 hover:bg-amber-600 text-white transition-colors cursor-pointer"
                  >
                    Suspend
                  </button>
                )}
                {t.status !== 'INACTIVE' && (
                  <Button variant="secondary" size="sm" onClick={() => setStatus(t.tenant_id, 'INACTIVE')}>
                    Deactivate
                  </Button>
                )}
              </div>
            </div>

            {/* Business Profile + Resource Footprint */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 bg-white rounded-xl border border-[#DCE5E1] p-6 shadow-[0_1px_3px_rgba(15,30,54,0.03)]">
                <h3 className="text-[16px] font-bold text-[#0F1E36] flex items-center gap-2 mb-4">
                  <Building2 className="w-4.5 h-4.5 text-[#2F6F5E]" />
                  Business Profile
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-y-5 gap-x-4">
                  <div>
                    <p className="text-[12px] font-medium text-slate-400">Tenant Code</p>
                    <p className="mt-0.5 text-[14.5px] font-bold text-[#0F1E36] font-mono">{String(t.tenant_id).toUpperCase()}</p>
                  </div>
                  <div>
                    <p className="text-[12px] font-medium text-slate-400">GSTIN</p>
                    <p className="mt-0.5 text-[14.5px] font-bold text-[#0F1E36] font-mono">{t.GSTIN || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[12px] font-medium text-slate-400">PAN</p>
                    <p className="mt-0.5 text-[14.5px] font-bold text-[#0F1E36] font-mono">{t.PAN || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[12px] font-medium text-slate-400">Phone</p>
                    <p className="mt-0.5 text-[14.5px] font-bold text-[#0F1E36] tabular-nums">{t.phone || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[12px] font-medium text-slate-400">Email</p>
                    <p className="mt-0.5 text-[14px] font-bold text-[#0F1E36] truncate">{t.email || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[12px] font-medium text-slate-400">Onboarded</p>
                    <p className="mt-0.5 text-[14.5px] font-bold text-[#0F1E36]">{t.createdAt ? formatDate(t.createdAt) : '—'}</p>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-[#DCE5E1] p-6 shadow-[0_1px_3px_rgba(15,30,54,0.03)]">
                <h3 className="text-[16px] font-bold text-[#0F1E36] mb-4">Resource Footprint</h3>
                <div className="divide-y divide-[#EDF2F0]">
                  <div className="py-3 flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[14px] text-slate-600">
                      <GitBranch className="w-4 h-4 text-[#2F6F5E]" /> Branches
                    </span>
                    <span className="text-[18px] font-extrabold text-[#0F1E36] tabular-nums">{branches.length}</span>
                  </div>
                  <div className="py-3 flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[14px] text-slate-600">
                      <Users className="w-4 h-4 text-[#2F6F5E]" /> Users
                    </span>
                    <span className="text-[18px] font-extrabold text-[#0F1E36] tabular-nums">{users.length}</span>
                  </div>
                  <div className="py-3 flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[14px] text-slate-600">
                      <CreditCard className="w-4 h-4 text-[#2F6F5E]" /> Subscriptions
                    </span>
                    <span className="text-[18px] font-extrabold text-[#0F1E36] tabular-nums">{subscriptions.length}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Branches Table */}
            <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E6ECE9]">
                <h3 className="text-[16px] font-bold text-[#0F1E36]">Tenant Branches ({branches.length})</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1]">
                      <th className="px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Branch ID</th>
                      <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Branch Name</th>
                      <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Address</th>
                      <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">GSTIN</th>
                      <th className="px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF2F0]">
                    {branches.length === 0 ? (
                      <tr><td colSpan={5} className="px-5 py-8 text-center text-[13.5px] text-slate-500">No branches found.</td></tr>
                    ) : (
                      branches.map((b) => (
                        <tr key={b.branch_id} className="hover:bg-[#F7FAF8]">
                          <td className="px-5 py-3 font-mono text-[12.5px] font-semibold text-slate-600 whitespace-nowrap">{b.branch_id}</td>
                          <td className="px-4 py-3 text-[14px] font-bold text-[#0F1E36] whitespace-nowrap">{b.branch_name}</td>
                          <td className="px-4 py-3 text-[13.5px] text-slate-600">{b.address || '—'}</td>
                          <td className="px-4 py-3 text-[13px] font-mono text-slate-600 whitespace-nowrap">{b.GSTIN || '—'}</td>
                          <td className="px-5 py-3"><StatusPill status={b.is_active ? 'ACTIVE' : 'INACTIVE'} /></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tenant Users Table */}
            <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E6ECE9]">
                <h3 className="text-[16px] font-bold text-[#0F1E36]">Tenant Users ({users.length})</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1]">
                      <th className="px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Name</th>
                      <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Email</th>
                      <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Phone</th>
                      <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Roles</th>
                      <th className="px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF2F0]">
                    {users.length === 0 ? (
                      <tr><td colSpan={5} className="px-5 py-8 text-center text-[13.5px] text-slate-500">No users found.</td></tr>
                    ) : (
                      users.map((u) => (
                        <tr key={u.user_id} className="hover:bg-[#F7FAF8]">
                          <td className="px-5 py-3 text-[14px] font-bold text-[#0F1E36] whitespace-nowrap">{u.name}</td>
                          <td className="px-4 py-3 text-[13.5px] text-slate-600 whitespace-nowrap">{u.email}</td>
                          <td className="px-4 py-3 text-[13.5px] text-slate-600 tabular-nums whitespace-nowrap">{u.phone || '—'}</td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1">
                              {(u.role_assignments_embedded || []).map((ra, idx) => (
                                <span key={idx} className="px-2 py-0.5 rounded-md bg-[#EEF5F2] text-[#174236] border border-[#CFE2DA] text-[11.5px] font-semibold">
                                  {ra.role_name}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-5 py-3"><StatusPill status={u.status} /></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Subscription History Table */}
            <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E6ECE9]">
                <h3 className="text-[16px] font-bold text-[#0F1E36]">Subscription History ({subscriptions.length})</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1]">
                      <th className="px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Plan</th>
                      <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Start</th>
                      <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">End</th>
                      <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Amount</th>
                      <th className="px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF2F0]">
                    {subscriptions.length === 0 ? (
                      <tr><td colSpan={5} className="px-5 py-8 text-center text-[13.5px] text-slate-500">No subscription records yet.</td></tr>
                    ) : (
                      subscriptions.map((s) => (
                        <tr key={s.subscription_id} className="hover:bg-[#F7FAF8]">
                          <td className="px-5 py-3">
                            <p className="text-[14px] font-bold text-[#0F1E36]">{s.plan_name || s.plan_id}</p>
                            <p className="text-[12px] text-slate-400 font-mono">{s.subscription_id}</p>
                          </td>
                          <td className="px-4 py-3 text-[13.5px] text-slate-600 whitespace-nowrap">{s.start_date ? formatDate(s.start_date) : '—'}</td>
                          <td className="px-4 py-3 text-[13.5px] text-slate-600 whitespace-nowrap">{s.end_date ? formatDate(s.end_date) : '—'}</td>
                          <td className="px-4 py-3 text-[13.5px] font-bold text-[#0F1E36] tabular-nums whitespace-nowrap">
                            {s.price != null ? formatINR(s.price) : '—'}
                          </td>
                          <td className="px-5 py-3"><StatusPill status={s.status} /></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  // ---------------- Tenant Organizations List View (Image 1 style) ----------------
  return (
    <div className="space-y-5 animate-pf-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-[24px] font-extrabold text-[#0F1E36] tracking-tight">Tenant Organizations</h2>
          <p className="text-[14px] text-slate-500 mt-0.5">
            Manage multi-tenant manufacturing businesses, account status, branch counts, and active subscriptions.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Button variant="accent" size="md" onClick={openOnboard}>
            <Plus className="w-4 h-4" /> Onboard Tenant
          </Button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white rounded-xl border border-[#DCE5E1] p-3.5 shadow-[0_1px_3px_rgba(15,30,54,0.03)] flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by tenant code, business name, GSTIN, or email..."
            className={`${inputClass} pl-10 py-2.5`}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${selectClass} sm:w-48 py-2.5`}
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
        <Button variant="primary" size="md" onClick={load}>
          Search
        </Button>
      </div>

      {/* Tenant Table */}
      <div className="bg-white rounded-xl border border-[#DCE5E1] shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1]">
                <th className="px-5 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Code</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Organization / Owner</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500 text-center">Branches</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500 text-center">Users</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Subscription Plan</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Status</th>
                <th className="px-4 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Created</th>
                <th className="px-5 py-3.5 text-[11.5px] font-bold uppercase tracking-wider text-slate-500 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF2F0]">
              {tenants.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center">
                    <Building2 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-[14.5px] font-semibold text-[#0F1E36]">
                      {loading ? 'Loading tenants...' : 'No tenants found'}
                    </p>
                  </td>
                </tr>
              ) : (
                tenants.map((t) => (
                  <tr key={t.tenant_id} className="hover:bg-[#F7FAF8] transition-colors">
                    <td className="px-5 py-4 font-mono text-[13px] font-extrabold text-[#0F1E36] whitespace-nowrap">
                      {String(t.tenant_id).toUpperCase()}
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-[#EAF4EF] border border-[#CFE2DA] text-[#1E5345] flex items-center justify-center shrink-0">
                          <Building2 className="w-4.5 h-4.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[14.5px] font-bold text-[#0F1E36] whitespace-nowrap">{t.business_name}</p>
                          <p className="text-[12.5px] text-slate-500 whitespace-nowrap">
                            {t.owner_name ? `${t.owner_name} · ` : ''}{t.owner_email || t.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-[14px] font-extrabold text-[#0F1E36] text-center tabular-nums">
                      {t.branch_count}
                    </td>
                    <td className="px-4 py-4 text-[14px] font-extrabold text-[#0F1E36] text-center tabular-nums">
                      {t.user_count}
                    </td>
                    <td className="px-4 py-4">
                      {t.subscription ? (
                        <div className="space-y-1">
                          <p className="text-[13.5px] font-bold text-[#0F1E36] whitespace-nowrap">{t.subscription.plan_name}</p>
                          <StatusPill status={t.subscription.status} />
                        </div>
                      ) : (
                        <span className="text-[12.5px] text-slate-400">No Subscription</span>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <StatusPill status={t.status} />
                    </td>
                    <td className="px-4 py-4 text-[13.5px] font-medium text-slate-600 whitespace-nowrap">
                      {t.createdAt ? formatDate(t.createdAt) : '—'}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openInspect(t.tenant_id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-semibold rounded-lg bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#2F6F5E]" /> Inspect
                        </button>
                        {t.status !== 'ACTIVE' ? (
                          <button
                            type="button"
                            onClick={() => setStatus(t.tenant_id, 'ACTIVE')}
                            className="px-3 py-1.5 text-[12.5px] font-semibold rounded-lg bg-[#174236] hover:bg-[#1E5345] text-white transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Activate
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setStatus(t.tenant_id, 'SUSPENDED')}
                            className="px-3 py-1.5 text-[12.5px] font-semibold rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Suspend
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

      {/* Onboard New Tenant Organization Modal */}
      <Modal
        open={onboardOpen}
        onClose={() => setOnboardOpen(false)}
        title="Onboard New Tenant Organization"
        subtitle="Creates the tenant, initial branch, Tenant Admin account, and optional SaaS plan."
        width="max-w-2xl"
      >
        <form onSubmit={handleOnboardSubmit} className="space-y-4" autoComplete="off">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Tenant Code" required>
              <input
                className={inputClass}
                required
                placeholder="E.G. HORIZON"
                value={onboardForm.tenant_id}
                onChange={(e) => setOnboardForm({ ...onboardForm, tenant_id: e.target.value })}
              />
            </Field>
            <Field label="Business Name" required>
              <input
                className={inputClass}
                required
                placeholder="e.g. Horizon Paper Products"
                value={onboardForm.business_name}
                onChange={(e) => setOnboardForm({ ...onboardForm, business_name: e.target.value })}
              />
            </Field>

            <Field label="Owner / Admin Name" required>
              <input
                className={inputClass}
                required
                placeholder="Full name"
                value={onboardForm.owner_name}
                onChange={(e) => setOnboardForm({ ...onboardForm, owner_name: e.target.value })}
              />
            </Field>
            <Field label="Admin Email" required>
              <input
                type="email"
                autoComplete="off"
                className={inputClass}
                required
                placeholder="admin@company.com"
                value={onboardForm.email}
                onChange={(e) => setOnboardForm({ ...onboardForm, email: e.target.value })}
              />
            </Field>

            <Field label="Phone (10 digits)" required>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                pattern="[0-9]{10}"
                title="Enter a valid 10-digit phone number"
                placeholder="10-digit phone number"
                className={inputClass}
                required
                value={onboardForm.phone}
                onChange={(e) => setOnboardForm({ ...onboardForm, phone: sanitizePhone(e.target.value) })}
              />
            </Field>
            <Field label="Initial Admin Password" required>
              <PasswordInput
                autoComplete="new-password"
                minLength={8}
                required
                placeholder="Min 8 characters"
                value={onboardForm.password}
                onChange={(e) => setOnboardForm({ ...onboardForm, password: e.target.value })}
              />
            </Field>

            <Field label="Initial Branch Code" required>
              <input
                className={inputClass}
                required
                placeholder="HQ"
                value={onboardForm.branch_code}
                onChange={(e) => setOnboardForm({ ...onboardForm, branch_code: e.target.value.toUpperCase() })}
              />
            </Field>
            <Field label="Initial Branch Name" required>
              <input
                className={inputClass}
                required
                placeholder="Head Office"
                value={onboardForm.branch_name}
                onChange={(e) => setOnboardForm({ ...onboardForm, branch_name: e.target.value })}
              />
            </Field>

            <Field label="City">
              <input
                className={inputClass}
                placeholder="City"
                value={onboardForm.city}
                onChange={(e) => setOnboardForm({ ...onboardForm, city: e.target.value })}
              />
            </Field>
            <Field label="State">
              <select
                className={selectClass}
                value={onboardForm.state}
                onChange={(e) => setOnboardForm({ ...onboardForm, state: e.target.value })}
              >
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </Field>

            <Field label="GSTIN (Optional, 15 chars)">
              <input
                className={inputClass}
                maxLength={15}
                placeholder="E.G. 08AABCR1234F1ZS"
                value={onboardForm.GSTIN}
                onChange={(e) => setOnboardForm({ ...onboardForm, GSTIN: e.target.value.toUpperCase() })}
              />
            </Field>
            <Field label="PAN (Optional, 10 chars)">
              <input
                className={inputClass}
                maxLength={10}
                placeholder="E.G. AABCR1234F"
                value={onboardForm.PAN}
                onChange={(e) => setOnboardForm({ ...onboardForm, PAN: e.target.value.toUpperCase() })}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Assign Initial SaaS Plan (Optional)">
              <select
                className={selectClass}
                value={onboardForm.plan_id}
                onChange={(e) => setOnboardForm({ ...onboardForm, plan_id: e.target.value })}
              >
                <option value="">No plan initially</option>
                {plans.map((p) => (
                  <option key={p.plan_id} value={p.plan_id}>
                    {p.plan_name} — ₹{p.price} / {p.billing_cycle}
                  </option>
                ))}
              </select>
            </Field>
            {onboardForm.plan_id && (
              <Field label="Initial Payment Status">
                <select
                  className={selectClass}
                  value={onboardForm.payment_status}
                  onChange={(e) => setOnboardForm({ ...onboardForm, payment_status: e.target.value })}
                >
                  <option value="PAID">Paid</option>
                  <option value="PENDING">Pending</option>
                  <option value="UNPAID">Unpaid</option>
                </select>
              </Field>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E6ECE9]">
            <Button variant="secondary" type="button" onClick={() => setOnboardOpen(false)}>
              Cancel
            </Button>
            <Button variant="accent" type="submit" disabled={creating}>
              {creating ? 'Creating...' : 'Create Tenant Workspace'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
