/**
 * @file Module 1: Dashboard — clean light Executive Control Center inspired dashboard
 * with live MongoDB KPIs (4 essential cards), Recharts analytics graphs, and
 * recent transactions / bills / purchase orders tables.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  Sun,
  Moon,
  Sunset,
  Calendar,
  Factory,
  BarChart3,
  IndianRupee,
  ShoppingCart,
  Boxes,
  ShieldCheck,
  ArrowRight,
  Clock,
  FileText,
  CreditCard,
  TrendingUp,
} from 'lucide-react';
import { PendingShortagesCard } from '../ui/PendingShortagesCard.jsx';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, CenteredLoader, StatusText } from '../ui/Primitives.jsx';
import { extractItems } from '../ui/LiveTable.jsx';
import { formatINR, formatQty } from '../../utils/calculations.js';

const PERIODS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'all', label: 'All Time' },
];

function getPeriodRange(periodId, customFrom = '', customTo = '') {
  const now = new Date();
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  if (periodId === 'custom' && (customFrom || customTo)) {
    const start = customFrom ? startOfDay(new Date(customFrom)) : null;
    const end = customTo ? endOfDay(new Date(customTo)) : null;
    const fromTxt = start ? start.toLocaleDateString('en-IN') : 'Start';
    const toTxt = end ? end.toLocaleDateString('en-IN') : 'Today';
    return { start, end, label: `Custom (${fromTxt} – ${toTxt})` };
  }

  if (periodId === 'today') {
    return { start: startOfDay(now), end: endOfDay(now), label: `Today (${now.toLocaleDateString('en-IN')})` };
  }
  if (periodId === 'yesterday') {
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    return { start: startOfDay(y), end: endOfDay(y), label: `Yesterday (${y.toLocaleDateString('en-IN')})` };
  }
  if (periodId === 'week') {
    const w = new Date(now);
    const day = w.getDay();
    const diff = day === 0 ? 6 : day - 1;
    w.setDate(w.getDate() - diff);
    return {
      start: startOfDay(w),
      end: endOfDay(now),
      label: `This Week (${w.toLocaleDateString('en-IN')} – ${now.toLocaleDateString('en-IN')})`,
    };
  }
  if (periodId === 'month') {
    const m = new Date(now.getFullYear(), now.getMonth(), 1);
    return {
      start: startOfDay(m),
      end: endOfDay(now),
      label: `This Month (${now.toLocaleString('en-IN', { month: 'long', year: 'numeric' })})`,
    };
  }
  return { start: null, end: null, label: 'All Time (Full History)' };
}

function inRange(dateVal, range) {
  if (!range.start && !range.end) return true;
  if (!dateVal) return false;
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return false;
  if (range.start && d < range.start) return false;
  if (range.end && d > range.end) return false;
  return true;
}

function formatDateShort(dateVal) {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return { text: 'Good Morning', Icon: Sun };
  if (h < 17) return { text: 'Good Afternoon', Icon: Sun };
  if (h < 20) return { text: 'Good Evening', Icon: Sunset };
  return { text: 'Good Evening', Icon: Moon };
}

function CustomTooltip({ active, payload, label, currency = true }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-white border border-[#DCE5E1] rounded-xl shadow-lg px-3.5 py-2.5 text-[13px]">
      <p className="font-bold text-[#0F1E36] mb-1">{label}</p>
      {payload.map((entry) => (
        <p key={entry.dataKey} className="flex items-center justify-between gap-4 text-slate-600 tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: entry.color }} />
            {entry.name}
          </span>
          <span className="font-bold text-[#0F1E36]">
            {currency ? formatINR(entry.value || 0) : entry.value}
          </span>
        </p>
      ))}
    </div>
  );
}

export function DashboardModule({ onNavigate }) {
  const { user, tenant, branches, activeBranchId, can } = useAuth();
  const [data, setData] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [payments, setPayments] = useState([]);
  const [returns, setReturns] = useState([]);
  const [period, setPeriod] = useState('all');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [draftFrom, setDraftFrom] = useState('');
  const [draftTo, setDraftTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const activeBranch = branches.find((b) => b.branch_id === activeBranchId);
  const range = useMemo(
    () => getPeriodRange(period, customFrom, customTo),
    [period, customFrom, customTo]
  );
  const greeting = getGreeting();
  const GreetingIcon = greeting.Icon;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const params = { branch_id: activeBranchId || undefined };
    try {
      const [dashRes, invRes, poRes, payRes, retRes] = await Promise.allSettled([
        can('dashboard:view') ? api.get('/dashboard', { params }) : Promise.resolve({ data: null }),
        can('invoices:read') ? api.get('/sales-invoices', { params: { ...params, limit: 50 } }) : Promise.resolve(null),
        can('purchase_orders:read') ? api.get('/purchase-orders', { params: { ...params, limit: 50 } }) : Promise.resolve(null),
        can('payments:read') ? api.get('/payments', { params: { ...params, limit: 50 } }) : Promise.resolve(null),
        can('returns:read') ? api.get('/returns', { params: { ...params, limit: 100 } }) : Promise.resolve(null),
      ]);

      if (dashRes.status === 'fulfilled') {
        if (dashRes.value?.data) setData(dashRes.value.data);
      } else {
        setError(dashRes.reason?.message || 'Failed to load dashboard data.');
      }

      if (invRes.status === 'fulfilled' && invRes.value) setInvoices(extractItems(invRes.value));
      if (poRes.status === 'fulfilled' && poRes.value) setPurchaseOrders(extractItems(poRes.value));
      if (payRes.status === 'fulfilled' && payRes.value) setPayments(extractItems(payRes.value));
      if (retRes.status === 'fulfilled' && retRes.value) {
        setReturns(extractItems(retRes.value).filter((r) => ['APPROVED', 'COMPLETED'].includes(r.status)));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, can]);

  useEffect(() => {
    load();
    const onDataChanged = () => load();
    window.addEventListener('paperflow:data-changed', onDataChanged);
    return () => window.removeEventListener('paperflow:data-changed', onDataChanged);
  }, [load]);

  // Period-filtered views
  const filteredInvoices = useMemo(
    () => invoices.filter((inv) => inRange(inv.invoice_date || inv.createdAt, range)),
    [invoices, range]
  );
  const filteredPOs = useMemo(
    () => purchaseOrders.filter((po) => inRange(po.po_date || po.createdAt, range)),
    [purchaseOrders, range]
  );
  const filteredPayments = useMemo(
    () => payments.filter((p) => inRange(p.payment_date || p.createdAt, range)),
    [payments, range]
  );
  const filteredReturns = useMemo(
    () => returns.filter((r) => inRange(r.return_date || r.createdAt, range)),
    [returns, range]
  );

  // Compute GST-inclusive sales return amount using the linked SalesInvoice line GST rate
  const getSalesReturnGrand = useCallback(
    (ret) => {
      const exGst = Number(ret.total_amount || 0);
      const srcInv = invoices.find((i) => i.invoice_id === ret.source_id);
      if (!srcInv) return exGst;
      const invTaxable = Number(srcInv.taxable_amount || 0);
      const invGst = Number(srcInv.cgst || 0) + Number(srcInv.sgst || 0) + Number(srcInv.igst || 0);
      const fallbackRatio = invTaxable > 0 ? invGst / invTaxable : 0;
      let retGst = 0;
      for (const ri of ret.items_embedded || []) {
        const lineTotal = Number(ri.line_total || Number(ri.quantity || 0) * Number(ri.unit_price || 0));
        const invLine = (srcInv.items_embedded || []).find((li) => li.product_id === ri.item_id);
        const lineRate = invLine ? Number(invLine.gst_rate || 0) / 100 : fallbackRatio;
        retGst += lineTotal * lineRate;
      }
      return exGst + retGst;
    },
    [invoices]
  );

  const periodSalesTotal = useMemo(() => {
    if (period === 'all') return Number(data?.sales_summary?.total_amount || 0);
    const gross = filteredInvoices
      .filter((i) => i.status === 'POSTED')
      .reduce((acc, i) => acc + Number(i.grand_total || 0), 0);
    const retSum = filteredReturns
      .filter((r) => r.return_type === 'SALES_RETURN')
      .reduce((acc, r) => acc + getSalesReturnGrand(r), 0);
    return Math.max(0, gross - retSum);
  }, [period, data, filteredInvoices, filteredReturns, getSalesReturnGrand]);

  const periodPurchaseTotal = useMemo(() => {
    if (period === 'all') return Number(data?.purchase_summary?.total_amount || 0);
    const gross = filteredPOs
      .filter((p) => p.status !== 'CANCELLED')
      .reduce((acc, p) => acc + Number(p.total_amount || 0), 0);
    const retSum = filteredReturns
      .filter((r) => r.return_type === 'PURCHASE_RETURN')
      .reduce((acc, r) => acc + Number(r.total_amount || 0), 0);
    return Math.max(0, gross - retSum);
  }, [period, data, filteredPOs, filteredReturns]);

  // Build real Sales vs Purchase monthly trend chart (last 6 months)
  const monthlyChartData = useMemo(() => {
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        month: d.toLocaleString('en-IN', { month: 'short' }),
        Sales: 0,
        Purchase: 0,
      });
    }
    const map = Object.fromEntries(months.map((m) => [m.key, m]));

    for (const inv of invoices) {
      if (inv.status === 'CANCELLED') continue;
      const d = new Date(inv.invoice_date || inv.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (map[key]) map[key].Sales += Number(inv.grand_total || 0);
    }

    for (const po of purchaseOrders) {
      if (po.status === 'CANCELLED') continue;
      const d = new Date(po.po_date || po.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (map[key]) map[key].Purchase += Number(po.total_amount || 0);
    }

    for (const ret of returns) {
      const d = new Date(ret.return_date || ret.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!map[key]) continue;
      if (ret.return_type === 'SALES_RETURN') {
        map[key].Sales = Math.max(0, map[key].Sales - getSalesReturnGrand(ret));
      } else if (ret.return_type === 'PURCHASE_RETURN') {
        map[key].Purchase = Math.max(0, map[key].Purchase - Number(ret.total_amount || 0));
      }
    }

    return months;
  }, [invoices, purchaseOrders, returns, getSalesReturnGrand]);

  // Operations Snapshot Bar Chart (live from /dashboard)
  const opsChartData = useMemo(
    () => [
      { name: 'Pending Prod', value: Number(data?.pending_production || 0), color: '#2F6F5E' },
      { name: 'WIP', value: Number(data?.work_in_progress || 0), color: '#0284C7' },
      { name: 'Pending QC', value: Number(data?.pending_qc || 0), color: '#D97706' },
      { name: 'Deliveries', value: Number(data?.pending_deliveries || 0), color: '#174236' },
    ],
    [data]
  );

  // Merge recent bills & POs into a unified recent bills/orders feed
  const recentBills = useMemo(() => {
    const invRows = filteredInvoices.map((inv) => ({
      id: inv.invoice_id || inv._id,
      type: 'Sales Invoice',
      ref: inv.invoice_number || inv.invoice_id || '—',
      date: inv.invoice_date || inv.createdAt,
      amount: Number(inv.grand_total || 0),
      status: inv.status || 'DRAFT',
      route: 'sales',
    }));
    const poRows = filteredPOs.map((po) => ({
      id: po.po_id || po._id,
      type: 'Purchase Order',
      ref: po.po_number || po.po_id || '—',
      date: po.po_date || po.createdAt,
      amount: Number(po.total_amount || 0),
      status: po.status || 'DRAFT',
      route: 'purchase',
    }));
    return [...invRows, ...poRows]
      .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
      .slice(0, 6);
  }, [filteredInvoices, filteredPOs]);

  const recentPayments = useMemo(
    () =>
      [...filteredPayments]
        .sort((a, b) => new Date(b.payment_date || b.createdAt || 0) - new Date(a.payment_date || a.createdAt || 0))
        .slice(0, 6),
    [filteredPayments]
  );

  // Keep both dashboard summary tables the exact same row count so card bottoms align with no empty trailing space.
  const matchedRowCount =
    recentBills.length > 0 && recentPayments.length > 0
      ? Math.min(recentBills.length, recentPayments.length)
      : 6;
  const visibleRecentBills = useMemo(
    () => recentBills.slice(0, matchedRowCount),
    [recentBills, matchedRowCount]
  );
  const visibleRecentPayments = useMemo(
    () => recentPayments.slice(0, matchedRowCount),
    [recentPayments, matchedRowCount]
  );

  const firstName = user?.name ? String(user.name).trim() : 'Admin';
  const totalStockUnits = Number(data?.raw_material_stock || 0) + Number(data?.finished_goods_stock || 0);

  return (
    <div className="space-y-6 animate-pf-in">
      {/* Compact Light Executive Header Card */}
      <section className="rounded-xl bg-gradient-to-br from-[#FFFFFF] via-[#F9FCFB] to-[#EEF5F2] border border-[#DCE5E1] px-5 py-4 shadow-[0_1px_6px_-2px_rgba(15,30,54,0.05)]">
        {/* Top Row: Greeting + Tenant + Actions + Live Clock */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3.5 border-b border-[#E5EDE9]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#E8F4EE] border border-[#CBE2D7] text-[#1E5345] flex items-center justify-center shrink-0">
              <GreetingIcon className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <h1 className="text-[18px] sm:text-[20px] font-extrabold text-[#0F1E36] tracking-tight truncate">
                  {greeting.text}, {firstName}!
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#E6F6EE] text-[#166534] border border-[#BCE3CE] text-[10.5px] font-bold tracking-wide">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] animate-pulse" />
                  LIVE
                </span>
                <span className="hidden sm:inline text-[12.5px] font-semibold text-slate-500 tabular-nums">
                  {clock.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className="text-[12.5px] text-slate-500 truncate">
                <span className="font-semibold text-[#174236]">{tenant?.business_name || 'PaperFlow ERP'}</span>
                {activeBranch ? ` · ${activeBranch.branch_name}` : ''}
                {' · '}
                {clock.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button variant="accent" size="sm" onClick={() => onNavigate('production')}>
              <Factory className="w-3.5 h-3.5" />
              Production
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onNavigate('reports')}>
              <BarChart3 className="w-3.5 h-3.5" />
              Reports
            </Button>
            <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </div>

        {/* Compact Filter Period Strip */}
        <div className="pt-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5 relative">
            <button
              type="button"
              onClick={() => {
                setDraftFrom(customFrom);
                setDraftTo(customTo);
                setCalendarOpen((prev) => !prev);
              }}
              title="Select custom date range"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-[0.06em] border transition-colors cursor-pointer mr-1 ${
                period === 'custom' || calendarOpen
                  ? 'bg-[#E6F2EC] text-[#174236] border-[#8BB5A3]'
                  : 'bg-white text-slate-600 border-[#D9E3DE] hover:border-[#8BB5A3] hover:text-[#174236]'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-[#2F6F5E]" />
              Period
            </button>
            {calendarOpen && (
              <div className="absolute left-0 top-9 z-40 w-[calc(100vw-2rem)] max-w-[300px] sm:w-[270px] bg-white border border-[#DCE5E1] rounded-xl p-3.5 shadow-xl space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[12px] font-extrabold text-[#0F1E36]">Select Date Range</p>
                  <button
                    type="button"
                    onClick={() => setCalendarOpen(false)}
                    className="text-slate-400 hover:text-slate-700 text-[16px] leading-none cursor-pointer"
                    aria-label="Close calendar"
                  >
                    ×
                  </button>
                </div>
                <div className="space-y-2">
                  <div>
                    <label className="block text-[10.5px] font-bold uppercase text-slate-500 mb-1">From Date</label>
                    <input
                      type="date"
                      value={draftFrom}
                      max={draftTo || undefined}
                      onChange={(e) => setDraftFrom(e.target.value)}
                      className="w-full h-[34px] px-2.5 rounded-lg border border-[#D4DFDA] text-[12.5px] text-[#0F1E36] focus:outline-none focus:border-[#2F6F5E]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-bold uppercase text-slate-500 mb-1">To Date</label>
                    <input
                      type="date"
                      value={draftTo}
                      min={draftFrom || undefined}
                      onChange={(e) => setDraftTo(e.target.value)}
                      className="w-full h-[34px] px-2.5 rounded-lg border border-[#D4DFDA] text-[12.5px] text-[#0F1E36] focus:outline-none focus:border-[#2F6F5E]"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCustomFrom('');
                      setCustomTo('');
                      setDraftFrom('');
                      setDraftTo('');
                      setPeriod('all');
                      setCalendarOpen(false);
                    }}
                    className="h-[28px] px-2.5 rounded-md text-[12px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (draftFrom || draftTo) {
                        setCustomFrom(draftFrom);
                        setCustomTo(draftTo);
                        setPeriod('custom');
                      }
                      setCalendarOpen(false);
                    }}
                    className="h-[28px] px-3 rounded-md bg-[#174236] hover:bg-[#1E5345] text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              </div>
            )}
            {PERIODS.map((p) => {
              const active = period === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setPeriod(p.id);
                    setCalendarOpen(false);
                  }}
                  className={`px-3 py-1 rounded-md text-[12.5px] font-semibold transition-all cursor-pointer border ${
                    active
                      ? 'bg-[#1E5345] text-white border-[#1E5345]'
                      : 'bg-white text-slate-600 border-[#D9E3DE] hover:border-[#8BB5A3] hover:text-[#174236]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-[#DCE5E1] text-[12px] text-slate-600 self-start md:self-auto">
            <span className="w-1.5 h-1.5 rounded-full bg-[#2F6F5E]" />
            <span>Range:</span>
            <strong className="text-[#0F1E36]">{range.label}</strong>
          </div>
        </div>
      </section>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-[14px] font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Prominent Red Low Stock Alert Banner at Top of Dashboard */}
      <PendingShortagesCard onNavigate={onNavigate} />

      {loading && !data ? (
        <div className="bg-white border border-[#DCE5E1] rounded-xl shadow-[0_1px_3px_rgba(15,30,54,0.03)]">
          <CenteredLoader label="Loading..." minHeight="min-h-[340px]" />
        </div>
      ) : (
      <>
      {/* 4 Essential KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Sales Revenue */}
        <button
          type="button"
          onClick={() => onNavigate('sales')}
          className="group text-left bg-white border border-[#DCE5E1] hover:border-[#95BFA9] rounded-xl p-5 shadow-[0_1px_3px_rgba(15,30,54,0.03)] hover:shadow-[0_10px_24px_-14px_rgba(23,66,54,0.22)] transition-all cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-[12px] font-bold uppercase tracking-[0.06em] text-slate-500">
              Sales Revenue
            </span>
            <span className="w-9 h-9 rounded-lg bg-[#E7F4EE] text-[#17523F] flex items-center justify-center shrink-0">
              <IndianRupee className="w-4.5 h-4.5" />
            </span>
          </div>
          <p className="mt-3 text-[28px] font-extrabold text-[#17523F] tabular-nums tracking-tight leading-tight">
            {formatINR(periodSalesTotal)}
          </p>
          <p className="mt-2 text-[13px] font-medium text-slate-600">
            {period === 'all' ? (data?.sales_summary?.count || 0) : filteredInvoices.filter((i) => i.status === 'POSTED').length} posted invoices
          </p>
          <p className="mt-1 text-[12.5px] text-slate-400 tabular-nums">
            Receivable: {formatINR(data?.customer_outstanding || 0)}
          </p>
        </button>

        {/* Card 2: Purchase Summary */}
        <button
          type="button"
          onClick={() => onNavigate('purchase')}
          className="group text-left bg-white border border-[#DCE5E1] hover:border-[#95BFA9] rounded-xl p-5 shadow-[0_1px_3px_rgba(15,30,54,0.03)] hover:shadow-[0_10px_24px_-14px_rgba(23,66,54,0.22)] transition-all cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-[12px] font-bold uppercase tracking-[0.06em] text-slate-500">
              Purchase Summary
            </span>
            <span className="w-9 h-9 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              <ShoppingCart className="w-4.5 h-4.5" />
            </span>
          </div>
          <p className="mt-3 text-[28px] font-extrabold text-[#0F1E36] tabular-nums tracking-tight leading-tight">
            {formatINR(periodPurchaseTotal)}
          </p>
          <p className="mt-2 text-[13px] font-medium text-slate-600">
            {period === 'all' ? (data?.purchase_summary?.count || 0) : filteredPOs.filter((p) => p.status !== 'CANCELLED').length} purchase orders
          </p>
          <p className="mt-1 text-[12.5px] text-slate-400 tabular-nums">
            Payable: {formatINR(data?.supplier_outstanding || 0)}
          </p>
        </button>

        {/* Card 3: Inventory Balance */}
        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="group text-left bg-white border border-[#DCE5E1] hover:border-[#95BFA9] rounded-xl p-5 shadow-[0_1px_3px_rgba(15,30,54,0.03)] hover:shadow-[0_10px_24px_-14px_rgba(23,66,54,0.22)] transition-all cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-[12px] font-bold uppercase tracking-[0.06em] text-slate-500">
              Live Stock Balance
            </span>
            <span className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <Boxes className="w-4.5 h-4.5" />
            </span>
          </div>
          <p className="mt-3 text-[28px] font-extrabold text-[#0F1E36] tabular-nums tracking-tight leading-tight">
            {formatQty(totalStockUnits, '')}
          </p>
          <p className="mt-2 text-[13px] font-medium text-slate-600 tabular-nums">
            RM: {formatQty(data?.raw_material_stock || 0, '')} · FG: {formatQty(data?.finished_goods_stock || 0, '')}
          </p>
          <p className="mt-1 text-[12.5px] text-slate-400">
            Customers: {data?.total_customers ?? 0} · Suppliers: {data?.total_suppliers ?? 0}
          </p>
        </button>

        {/* Card 4: Production & QC */}
        <button
          type="button"
          onClick={() => onNavigate('qc')}
          className="group text-left bg-white border border-[#DCE5E1] hover:border-[#95BFA9] rounded-xl p-5 shadow-[0_1px_3px_rgba(15,30,54,0.03)] hover:shadow-[0_10px_24px_-14px_rgba(23,66,54,0.22)] transition-all cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-[12px] font-bold uppercase tracking-[0.06em] text-slate-500">
              Production &amp; QC
            </span>
            <span className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4.5 h-4.5" />
            </span>
          </div>
          <p className="mt-3 text-[28px] font-extrabold text-[#0F1E36] tabular-nums tracking-tight leading-tight">
            {(data?.pending_production ?? 0) + (data?.work_in_progress ?? 0)}{' '}
            <span className="text-[17px] font-bold text-slate-500">Jobs</span>
          </p>
          <p className="mt-2 text-[13px] font-medium text-slate-600">
            Pending QC: {data?.pending_qc ?? 0} · Rejected: {data?.rejected_stock ?? 0}
          </p>
          <p className="mt-1 text-[12.5px] text-[#1E5345] font-semibold">
            Pending Deliveries: {data?.pending_deliveries ?? 0}
          </p>
        </button>
      </section>

      {/* Analytics Graphs Row */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Sales vs Purchase Trend (6 months) */}
        <div className="lg:col-span-2 bg-white border border-[#DCE5E1] rounded-xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,30,54,0.03)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h3 className="text-[17px] font-bold text-[#0F1E36] flex items-center gap-2">
                <TrendingUp className="w-4.5 h-4.5 text-[#2F6F5E]" />
                Sales vs Purchase Trend
              </h3>
              <p className="text-[13px] text-slate-500 mt-0.5">Last 6 months live invoice &amp; PO value</p>
            </div>
            <div className="flex items-center gap-4 text-[12.5px] font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#2F6F5E]" /> Sales
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0284C7]" /> Purchase
              </span>
            </div>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="pfSalesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2F6F5E" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2F6F5E" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="pfPurchaseFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0284C7" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0284C7" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8EFEC" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12.5, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 12, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => (v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`)}
                />
                <Tooltip content={<CustomTooltip currency />} />
                <Area type="monotone" dataKey="Sales" stroke="#2F6F5E" strokeWidth={2.5} fill="url(#pfSalesFill)" />
                <Area type="monotone" dataKey="Purchase" stroke="#0284C7" strokeWidth={2.2} fill="url(#pfPurchaseFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Operations Queue Breakdown */}
        <div className="bg-white border border-[#DCE5E1] rounded-xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,30,54,0.03)]">
          <div className="mb-5">
            <h3 className="text-[17px] font-bold text-[#0F1E36]">Operational Queues</h3>
            <p className="text-[13px] text-slate-500 mt-0.5">Active items across workflow stages</p>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={opsChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barSize={32}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8EFEC" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11.5, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip content={<CustomTooltip currency={false} />} cursor={{ fill: '#F3F7F5' }} />
                <Bar dataKey="value" name="Count" radius={[6, 6, 0, 0]}>
                  {opsChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Recent Bills / Invoices & Recent Payments Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* Recent Bills & Purchase Orders */}
        <div className="bg-white border border-[#DCE5E1] rounded-xl shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6ECE9] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#EAF4EF] text-[#1E5345] flex items-center justify-center">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-[16px] font-bold text-[#0F1E36]">Recent Bills &amp; Orders</h3>
                <p className="text-[12.5px] text-slate-500">Latest sales invoices &amp; purchase orders</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#1E5345] hover:text-[#174236] cursor-pointer"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto no-scrollbar">
            {recentBills.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <div className="w-11 h-11 rounded-full bg-[#F1F6F4] text-[#2F6F5E] flex items-center justify-center mx-auto mb-2.5">
                  <Clock className="w-5 h-5" />
                </div>
                <p className="text-[14.5px] font-semibold text-[#0F1E36]">No bills or orders in this period</p>
                <p className="text-[13px] text-slate-500 mt-0.5">Switch the filter period or create an invoice / PO.</p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F6F9F8] border-b border-[#E6ECE9]">
                    <th className="px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Document</th>
                    <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Date</th>
                    <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500 text-right">Amount</th>
                    <th className="px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0]">
                  {visibleRecentBills.map((row) => (
                    <tr
                      key={`${row.type}-${row.id}`}
                      onClick={() => onNavigate(row.route)}
                      className="hover:bg-[#F7FAF8] transition-colors cursor-pointer"
                    >
                      <td className="px-5 py-3.5">
                        <p className="text-[13.5px] font-bold text-[#0F1E36]">{row.ref}</p>
                        <p className="text-[12px] text-slate-500">{row.type}</p>
                      </td>
                      <td className="px-4 py-3.5 text-[13px] text-slate-600 whitespace-nowrap">
                        {formatDateShort(row.date)}
                      </td>
                      <td className="px-4 py-3.5 text-[13.5px] font-bold text-[#0F1E36] text-right tabular-nums whitespace-nowrap">
                        {formatINR(row.amount)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <StatusText status={row.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Recent Payments & Transactions */}
        <div className="bg-white border border-[#DCE5E1] rounded-xl shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6ECE9] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center">
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-[16px] font-bold text-[#0F1E36]">Recent Transactions</h3>
                <p className="text-[12.5px] text-slate-500">Latest customer receipts &amp; supplier payments</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#1E5345] hover:text-[#174236] cursor-pointer"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto no-scrollbar">
            {recentPayments.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <div className="w-11 h-11 rounded-full bg-[#F1F6F4] text-[#2F6F5E] flex items-center justify-center mx-auto mb-2.5">
                  <CreditCard className="w-5 h-5" />
                </div>
                <p className="text-[14.5px] font-semibold text-[#0F1E36]">No transactions in this period</p>
                <p className="text-[13px] text-slate-500 mt-0.5">Posted receipts and supplier payments will appear here.</p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F6F9F8] border-b border-[#E6ECE9]">
                    <th className="px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Type / Mode</th>
                    <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500">Date</th>
                    <th className="px-4 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500 text-right">Amount</th>
                    <th className="px-5 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2F0]">
                  {visibleRecentPayments.map((pay) => {
                    const isReceipt = pay.payment_type === 'CUSTOMER_RECEIPT';
                    return (
                      <tr key={pay.payment_id || pay._id} className="hover:bg-[#F7FAF8] transition-colors">
                        <td className="px-5 py-3.5">
                          <p className="text-[13.5px] font-bold text-[#0F1E36]">
                            {isReceipt ? 'Customer Receipt' : 'Supplier Payment'}
                          </p>
                          <p className="text-[12px] text-slate-500">{pay.payment_mode || '—'}</p>
                        </td>
                        <td className="px-4 py-3.5 text-[13px] text-slate-600 whitespace-nowrap">
                          {formatDateShort(pay.payment_date || pay.createdAt)}
                        </td>
                        <td
                          className={`px-4 py-3.5 text-[13.5px] font-bold text-right tabular-nums whitespace-nowrap ${
                            isReceipt ? 'text-[#17523F]' : 'text-[#0F1E36]'
                          }`}
                        >
                          {isReceipt ? '+' : '−'}
                          {formatINR(pay.amount || 0)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <StatusText status={pay.status || 'POSTED'} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </section>
      </>
      )}
    </div>
  );
}
