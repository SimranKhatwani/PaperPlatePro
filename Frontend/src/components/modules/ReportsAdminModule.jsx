/**
 * @file Module 11: Reports & Administration — Complete Manufacturing Financial Reporting Centre.
 * Strictly contained inside this single module (no Dashboard financial cards, no extra sidebar modules).
 * Preserves existing Operational Reports, Business Settings, and immutable Audit History.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Eye,
  RefreshCw,
  Save,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, sanitizePhone, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';

const FIN_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'purchase', label: 'Purchase Analysis' },
  { id: 'production', label: 'Production Costing' },
  { id: 'sales', label: 'Sales & Revenue' },
  { id: 'product-profitability', label: 'Product Profitability' },
  { id: 'order-profitability', label: 'Order Profitability' },
  { id: 'pnl', label: 'P&L Statement' },
  { id: 'inventory-valuation', label: 'Inventory Valuation' },
  { id: 'legacy-reports', label: 'Operational Reports' },
  { id: 'settings', label: 'Business Settings' },
  { id: 'audit', label: 'Audit History' },
];

const DATE_PRESETS = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'quarter', label: 'This Quarter' },
  { id: 'fy', label: 'Financial Year' },
  { id: 'custom', label: 'Custom Range' },
];

const formatMonthLabel = (value) => {
  if (!value || typeof value !== 'string') return value || '';
  const match = value.match(/^(\d{4})-(\d{2})$/);
  if (!match) return value;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, 1);
  return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
};

const formatCompactINR = (value) => {
  const n = Number(value) || 0;
  if (Math.abs(n) >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (Math.abs(n) >= 1000) return `₹${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k`;
  return `₹${n}`;
};

const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-[#DCE5E1] rounded-xl px-3.5 py-2.5 shadow-[0_8px_24px_-8px_rgba(15,30,54,0.18)] min-w-[190px]">
      <p className="text-[12px] font-extrabold text-[#0F1E36] pb-1.5 mb-1.5 border-b border-[#EEF3F1]">
        {formatMonthLabel(label)}
      </p>
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={entry.dataKey} className="flex items-center justify-between gap-4 text-[12px]">
            <span className="flex items-center gap-1.5 text-slate-600 font-medium">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
              {entry.name}
            </span>
            <span className="font-bold text-[#0F1E36] tabular-nums">{formatINR(entry.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const KpiCard = ({ label, value, sub, tone = 'default' }) => {
  const valueTone =
    tone === 'green' ? 'text-[#174236]'
    : tone === 'red' ? 'text-red-700'
    : tone === 'amber' ? 'text-amber-700'
    : 'text-[#0F1E36]';
  return (
    <div className="bg-white border border-[#DCE5E1] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,30,54,0.03)]">
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`text-[21px] font-extrabold tabular-nums mt-1.5 leading-tight ${valueTone}`}>{value}</p>
      {sub && <p className="text-[11.5px] text-slate-500 mt-1">{sub}</p>}
    </div>
  );
};

export function ReportsAdminModule() {
  const { activeBranchId, can, toast } = useAuth();
  const [tab, setTab] = useState('overview');
  const [preset, setPreset] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [productId, setProductId] = useState('');

  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);

  const [finData, setFinData] = useState(null);
  const [reportType, setReportType] = useState('sales');
  const [rows, setRows] = useState([]);
  const [tenantForm, setTenantForm] = useState({ business_name: '', phone: '', GSTIN: '', PAN: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [viewAudit, setViewAudit] = useState(null);

  const isFinancialTab = !['legacy-reports', 'settings', 'audit'].includes(tab);

  useEffect(() => {
    Promise.all([
      api.get('/customers', { params: { limit: 100 } }).catch(() => null),
      api.get('/suppliers', { params: { limit: 100 } }).catch(() => null),
      api.get('/finished-goods', { params: { limit: 100 } }).catch(() => null),
    ]).then(([c, s, p]) => {
      if (c) setCustomers(extractItems(c));
      if (s) setSuppliers(extractItems(s));
      if (p) setProducts(extractItems(p));
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (isFinancialTab) {
        const params = {
          branch_id: activeBranchId || undefined,
          preset: preset !== 'custom' ? preset : undefined,
          from_date: preset === 'custom' && fromDate ? fromDate : undefined,
          to_date: preset === 'custom' && toDate ? toDate : undefined,
          customer_id: customerId || undefined,
          supplier_id: supplierId || undefined,
          product_id: productId || undefined,
        };
        const res = await api.get(`/reports/financial/${tab}`, { params, skipCache: true });
        setFinData(res?.data || null);
      } else if (tab === 'legacy-reports') {
        const res = await api.get(`/reports/${reportType}`, { params: { branch_id: activeBranchId || undefined } });
        setRows(extractItems(res));
      } else if (tab === 'settings') {
        const res = await api.get('/tenants/me');
        const t = res.data?.tenant || {};
        setTenantForm({ business_name: t.business_name || '', phone: t.phone || '', GSTIN: t.GSTIN || '', PAN: t.PAN || '' });
      } else {
        const res = await api.get('/audit-logs', { params: { limit: 100 } });
        setRows(extractItems(res));
      }
    } catch (err) {
      setError(err.message);
      setFinData(null);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [tab, isFinancialTab, reportType, activeBranchId, preset, fromDate, toDate, customerId, supplierId, productId]);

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

  const reportColumns = rows.length
    ? Object.keys(rows[0]).filter((k) => typeof rows[0][k] !== 'object').slice(0, 7).map((k) => ({ key: k, label: k.replace(/_/g, ' ') }))
    : [{ key: 'id', label: 'Record' }];

  const auditColumns = [
    { key: 'created_at', label: 'Timestamp', render: (r) => formatDate(r.created_at) },
    { key: 'module', label: 'Module' },
    { key: 'action', label: 'Action' },
    { key: 'record_id', label: 'Record', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.record_id}>{shortId(r.record_id)}</span> },
    { key: 'user_id', label: 'User', render: (r) => <span className="font-mono text-[12.5px] text-slate-700" title={r.user_id}>{shortId(r.user_id)}</span> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <button type="button" onClick={() => setViewAudit(r)} className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer">
          <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
        </button>
      ),
    },
  ];

  const simpleTable = (title, cols, dataRows = []) => (
    <div className="bg-white border border-[#DCE5E1] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,30,54,0.03)]">
      <div className="px-4 py-3 bg-[#F8FBFA] border-b border-[#DCE5E1]">
        <h3 className="text-[13.5px] font-extrabold text-[#0F1E36]">{title}</h3>
      </div>
      <div className="overflow-x-auto no-scrollbar">
        <table className="w-full text-[12.5px] border-collapse">
          <thead>
            <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1] text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
              {cols.map((c) => (
                <th key={c.key} className={`py-2.5 px-3 ${c.align === 'right' ? 'text-right' : 'text-left'} whitespace-nowrap`}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF3F1]">
            {dataRows.length === 0 ? (
              <tr><td colSpan={cols.length} className="py-8 text-center text-slate-400">No records in selected filter range.</td></tr>
            ) : dataRows.map((r, i) => (
              <tr key={i} className="hover:bg-[#FAFCFB]">
                {cols.map((c) => (
                  <td key={c.key} className={`py-2.5 px-3 ${c.align === 'right' ? 'text-right tabular-nums' : 'text-left'} whitespace-nowrap`}>
                    {c.render ? c.render(r) : (r[c.key] ?? '—')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Administration"
        subtitle="Manufacturing financial reports, profitability analysis, inventory valuation, business settings, and audit logs."
        actions={<Button variant="secondary" size="sm" onClick={load}><RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh</Button>}
      />

      <SectionTabs active={tab} onChange={setTab} tabs={FIN_TABS} wrap />

      {/* Consistent Financial Filters */}
      {isFinancialTab && (
        <div className="bg-white border border-[#DCE5E1] rounded-xl p-3.5 flex flex-wrap items-end gap-3 shadow-[0_1px_2px_rgba(15,30,54,0.03)]">
          <div className="min-w-[140px]">
            <label className="block text-[10.5px] font-bold uppercase text-slate-500 mb-1">Period</label>
            <select className={selectClass} value={preset} onChange={(e) => setPreset(e.target.value)}>
              {DATE_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </div>
          {preset === 'custom' && (
            <>
              <div>
                <label className="block text-[10.5px] font-bold uppercase text-slate-500 mb-1">From</label>
                <input type="date" className={inputClass} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
              </div>
              <div>
                <label className="block text-[10.5px] font-bold uppercase text-slate-500 mb-1">To</label>
                <input type="date" className={inputClass} value={toDate} onChange={(e) => setToDate(e.target.value)} />
              </div>
            </>
          )}
          <div className="min-w-[160px]">
            <label className="block text-[10.5px] font-bold uppercase text-slate-500 mb-1">Customer</label>
            <select className={selectClass} value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">All Customers</option>
              {customers.map((c) => <option key={c.customer_id} value={c.customer_id}>{c.customer_name}</option>)}
            </select>
          </div>
          <div className="min-w-[160px]">
            <label className="block text-[10.5px] font-bold uppercase text-slate-500 mb-1">Supplier</label>
            <select className={selectClass} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">All Suppliers</option>
              {suppliers.map((s) => <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name}</option>)}
            </select>
          </div>
          <div className="min-w-[170px]">
            <label className="block text-[10.5px] font-bold uppercase text-slate-500 mb-1">Finished Good</label>
            <select className={selectClass} value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">All Finished Goods</option>
              {products.map((p) => <option key={p.product_id} value={p.product_id}>{p.product_name}</option>)}
            </select>
          </div>
        </div>
      )}

      {error && isFinancialTab && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 text-[13px] font-semibold text-red-700">{error}</div>
      )}

      {/* 1. OVERVIEW */}
      {tab === 'overview' && finData?.summary && (
        <div className="space-y-4">
          {(!finData.summary.net_profit_complete || finData.summary.has_incomplete_costs) && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-[12.5px] text-amber-900">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>
                {!finData.summary.net_profit_complete && 'Net Profit is incomplete because no standalone operating expense ledger is recorded. '}
                {finData.summary.has_incomplete_costs && 'Some sold products are missing BOM or GRN weighted-average costs — verify master costs for exact Gross Profit.'}
              </span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <KpiCard label="Sales Revenue (Ex-GST)" value={formatINR(finData.summary.sales_revenue_ex_gst)} sub={`GST collected: ${formatINR(finData.summary.sales_gst_collected)}`} tone="green" />
            <KpiCard label="Purchase Value (GRN)" value={formatINR(finData.summary.purchase_value)} sub="Posted GRN bills" />
            <KpiCard label="Production Material Cost" value={formatINR(finData.summary.production_cost)} sub="Actual material issues" />
            <KpiCard label="COGS (Sold Goods)" value={formatINR(finData.summary.cogs)} sub="Excludes unsold FG" />
            <KpiCard label="Gross Profit" value={formatINR(finData.summary.gross_profit)} sub={`Margin: ${finData.summary.gross_margin_pct}%`} tone={finData.summary.gross_profit >= 0 ? 'green' : 'red'} />
            <KpiCard label="Net Profit (Incomplete)" value={formatINR(finData.summary.net_profit)} sub="Operating expenses not tracked" tone="amber" />
            <KpiCard label="Receivables / Payables" value={formatINR(finData.summary.receivables)} sub={`Payables: ${formatINR(finData.summary.payables)}`} />
            <KpiCard label="Inventory Valuation" value={formatINR(finData.summary.total_inventory_value)} sub={`RM: ${formatINR(finData.summary.rm_inventory_value)} · FG: ${formatINR(finData.summary.fg_inventory_value)}`} tone="green" />
          </div>

          <div className="bg-white border border-[#DCE5E1] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,30,54,0.03)]">
            <div className="flex items-center gap-2 mb-3">
              <BarChart3 className="w-4 h-4 text-[#174236]" />
              <h3 className="text-[14px] font-extrabold text-[#0F1E36]">Monthly Revenue vs COGS &amp; Gross Profit</h3>
            </div>
            {(finData.charts?.monthly || []).length === 0 ? (
              <p className="text-[13px] text-slate-400 py-8 text-center">No posted invoice data in selected period.</p>
            ) : (
              <div className="h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={finData.charts.monthly}
                    margin={{ top: 10, right: 16, left: 4, bottom: 8 }}
                    barGap={10}
                    barCategoryGap="28%"
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8EFEC" vertical={false} />
                    <XAxis
                      dataKey="month"
                      tickFormatter={formatMonthLabel}
                      axisLine={{ stroke: '#DCE5E1' }}
                      tickLine={false}
                      tick={{ fontSize: 12, fill: '#475569', fontWeight: 500 }}
                      dy={6}
                    />
                    <YAxis
                      tickFormatter={formatCompactINR}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                      tick={{ fontSize: 12, fill: '#64748B' }}
                    />
                    <Tooltip
                      content={<ChartTooltip />}
                      cursor={{ fill: 'rgba(23, 66, 54, 0.04)', radius: 8 }}
                    />
                    <Legend
                      iconType="circle"
                      iconSize={8}
                      wrapperStyle={{ paddingTop: 14, fontSize: 12.5, color: '#334155' }}
                    />
                    <Bar dataKey="revenue" name="Revenue (Ex-GST)" fill="#174236" radius={[6, 6, 0, 0]} maxBarSize={44} />
                    <Bar dataKey="cost" name="COGS" fill="#D97706" radius={[6, 6, 0, 0]} maxBarSize={44} />
                    <Bar dataKey="profit" name="Gross Profit" fill="#2F6F5E" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. PURCHASE ANALYSIS */}
      {tab === 'purchase' && finData?.section === 'purchase' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <KpiCard label="Total Purchase Value" value={formatINR(finData.summary.total_purchase_value)} tone="green" />
            <KpiCard label="Posted GRNs" value={finData.summary.total_grns} />
            <KpiCard label="Supplier Payables" value={formatINR(finData.summary.payables)} tone="amber" />
          </div>
          {simpleTable('Supplier-wise Purchases', [
            { key: 'supplier_name', label: 'Supplier' },
            { key: 'grn_count', label: 'GRNs', align: 'right' },
            { key: 'total_value', label: 'Purchase Value', align: 'right', render: (r) => formatINR(r.total_value) },
            { key: 'freight', label: 'Freight', align: 'right', render: (r) => formatINR(r.freight) },
          ], finData.by_supplier)}
          {simpleTable('Raw Material-wise Purchases', [
            { key: 'material_name', label: 'Raw Material' },
            { key: 'total_qty', label: 'Qty', align: 'right', render: (r) => `${r.total_qty} ${r.unit}` },
            { key: 'weighted_avg_cost', label: 'Weighted Avg Cost', align: 'right', render: (r) => formatINR(r.weighted_avg_cost) },
            { key: 'total_value', label: 'Total Value', align: 'right', render: (r) => formatINR(r.total_value) },
          ], finData.by_material)}
        </div>
      )}

      {/* 3. PRODUCTION COSTING */}
      {tab === 'production' && finData?.section === 'production' && simpleTable('Work Order-wise Production Costing', [
        { key: 'work_order_number', label: 'WO #' },
        { key: 'product_name', label: 'Product' },
        { key: 'planned_qty', label: 'Planned', align: 'right' },
        { key: 'produced_qty', label: 'Produced', align: 'right' },
        { key: 'rejected_qty', label: 'Rejected', align: 'right' },
        { key: 'estimated_bom_cost', label: 'Est. BOM Cost', align: 'right', render: (r) => formatINR(r.estimated_bom_cost) },
        { key: 'actual_material_cost', label: 'Actual Cost', align: 'right', render: (r) => formatINR(r.actual_material_cost) },
        { key: 'variance', label: 'Variance', align: 'right', render: (r) => <span className={r.variance > 0 ? 'text-red-600 font-bold' : 'text-[#174236] font-bold'}>{formatINR(r.variance)}</span> },
        { key: 'cost_per_piece', label: 'Cost/Pc', align: 'right', render: (r) => formatINR(r.cost_per_piece) },
        { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
      ], finData.rows)}

      {/* 4. SALES & REVENUE */}
      {tab === 'sales' && finData?.section === 'sales' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
            <KpiCard label="Gross Sales (Ex-GST)" value={formatINR(finData.summary.gross_sales_ex_gst)} />
            <KpiCard label="Sales Returns" value={formatINR(finData.summary.sales_returns_ex_gst)} tone="red" />
            <KpiCard label="Net Sales Revenue" value={formatINR(finData.summary.net_sales_revenue)} tone="green" />
            <KpiCard label="GST Collected" value={formatINR(finData.summary.total_gst)} />
          </div>
          {simpleTable('Customer-wise Sales', [
            { key: 'customer_name', label: 'Customer' },
            { key: 'invoices', label: 'Invoices', align: 'right' },
            { key: 'revenue_ex_gst', label: 'Revenue (Ex-GST)', align: 'right', render: (r) => formatINR(r.revenue_ex_gst) },
            { key: 'gst', label: 'GST', align: 'right', render: (r) => formatINR(r.gst) },
            { key: 'grand_total', label: 'Grand Total', align: 'right', render: (r) => formatINR(r.grand_total) },
          ], finData.by_customer)}
          {simpleTable('Product-wise Sales', [
            { key: 'product_name', label: 'Product' },
            { key: 'qty_sold', label: 'Qty Sold', align: 'right', render: (r) => `${r.qty_sold} ${r.unit}` },
            { key: 'avg_price', label: 'Avg Price', align: 'right', render: (r) => formatINR(r.avg_price) },
            { key: 'revenue_ex_gst', label: 'Revenue (Ex-GST)', align: 'right', render: (r) => formatINR(r.revenue_ex_gst) },
          ], finData.by_product)}
        </div>
      )}

      {/* 5. PRODUCT PROFITABILITY */}
      {tab === 'product-profitability' && finData?.section === 'product-profitability' && simpleTable('Product-wise Profitability', [
        { key: 'product_name', label: 'Finished Good' },
        { key: 'selling_unit', label: 'Unit' },
        { key: 'qty_sold', label: 'Qty Sold', align: 'right' },
        { key: 'avg_selling_price', label: 'Avg Price', align: 'right', render: (r) => formatINR(r.avg_selling_price) },
        { key: 'unit_cost', label: 'Mfg Cost/Unit', align: 'right', render: (r) => formatINR(r.unit_cost) },
        { key: 'revenue_ex_gst', label: 'Revenue', align: 'right', render: (r) => formatINR(r.revenue_ex_gst) },
        { key: 'cogs', label: 'COGS', align: 'right', render: (r) => formatINR(r.cogs) },
        { key: 'gross_profit', label: 'Gross Profit', align: 'right', render: (r) => <span className={`font-bold ${r.gross_profit >= 0 ? 'text-[#174236]' : 'text-red-600'}`}>{formatINR(r.gross_profit)}</span> },
        { key: 'gross_margin_pct', label: 'Margin %', align: 'right', render: (r) => `${r.gross_margin_pct}%` },
      ], finData.rows)}

      {/* 6. ORDER PROFITABILITY */}
      {tab === 'order-profitability' && finData?.section === 'order-profitability' && simpleTable('Order-wise Profitability', [
        { key: 'sales_order_number', label: 'Sales Order' },
        { key: 'customer_name', label: 'Customer' },
        { key: 'ordered_qty', label: 'Ordered', align: 'right' },
        { key: 'invoiced_qty', label: 'Invoiced', align: 'right' },
        { key: 'net_sales_revenue', label: 'Net Revenue', align: 'right', render: (r) => formatINR(r.net_sales_revenue) },
        { key: 'cogs', label: 'COGS', align: 'right', render: (r) => formatINR(r.cogs) },
        { key: 'gross_profit', label: 'Gross Profit', align: 'right', render: (r) => <span className={`font-bold ${r.gross_profit >= 0 ? 'text-[#174236]' : 'text-red-600'}`}>{formatINR(r.gross_profit)}</span> },
        { key: 'gross_margin_pct', label: 'Margin %', align: 'right', render: (r) => `${r.gross_margin_pct}%` },
        { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
      ], finData.rows)}

      {/* 7. PROFIT & LOSS STATEMENT */}
      {tab === 'pnl' && finData?.statement && (
        <div className="bg-white border border-[#DCE5E1] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,30,54,0.03)] max-w-2xl">
          <div className="px-5 py-3.5 bg-[#174236] text-white">
            <h3 className="text-[15px] font-extrabold">Profit &amp; Loss Statement</h3>
            <p className="text-[11.5px] text-white/80">Excludes GST · Based on posted ERP transactions</p>
          </div>
          <div className="divide-y divide-[#EDF2F0] text-[13.5px]">
            {[
              ['Gross Sales Revenue (Ex-GST)', finData.statement.gross_sales_ex_gst, ''],
              ['Less: Sales Returns', -finData.statement.sales_returns_ex_gst, 'text-red-600'],
              ['Net Sales Revenue', finData.statement.net_sales_revenue, 'font-extrabold bg-[#F7FAF9]'],
              ['Less: Cost of Goods Sold (COGS)', -finData.statement.cogs, 'text-red-600'],
              ['Gross Profit', finData.statement.gross_profit, 'font-extrabold text-[#174236] bg-[#EEF6F3]'],
              ['Operating Expenses', -finData.statement.operating_expenses, 'text-slate-600'],
              ['Other Income / Adjustments', finData.statement.other_income - finData.statement.other_expenses, 'text-slate-700'],
              [finData.statement.net_profit_complete ? 'Net Profit / (Loss)' : 'Net Profit (Incomplete — OpEx not tracked)', finData.statement.net_profit, 'font-extrabold text-[15px] bg-[#174236]/10 text-[#0F1E36]'],
            ].map(([label, val, cls], idx) => (
              <div key={idx} className={`flex justify-between px-5 py-2.5 ${cls}`}>
                <span>{label}</span>
                <span className="tabular-nums font-bold">{formatINR(val)}</span>
              </div>
            ))}
          </div>
          {(finData.notes || []).length > 0 && (
            <div className="px-5 py-3 bg-[#F8FBFA] border-t border-[#DCE5E1] text-[11.5px] text-slate-600 space-y-1">
              {finData.notes.map((n, i) => <p key={i}>• {n}</p>)}
            </div>
          )}
        </div>
      )}

      {/* 8. INVENTORY VALUATION */}
      {tab === 'inventory-valuation' && finData?.section === 'inventory-valuation' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <KpiCard label="Raw Material Value" value={formatINR(finData.summary.rm_inventory_value)} />
            <KpiCard label="Finished Goods Value" value={formatINR(finData.summary.fg_inventory_value)} />
            <KpiCard label="Total Closing Valuation" value={formatINR(finData.summary.total_inventory_value)} tone="green" />
          </div>
          {simpleTable('Raw Material Valuation (Weighted Avg Cost)', [
            { key: 'code', label: 'Code' },
            { key: 'name', label: 'Raw Material' },
            { key: 'total_in', label: 'In', align: 'right' },
            { key: 'total_out', label: 'Out', align: 'right' },
            { key: 'closing_qty', label: 'Closing Qty', align: 'right', render: (r) => `${r.closing_qty} ${r.unit}` },
            { key: 'weighted_avg_cost', label: 'W.Avg Cost', align: 'right', render: (r) => formatINR(r.weighted_avg_cost) },
            { key: 'closing_value', label: 'Closing Value', align: 'right', render: (r) => <strong>{formatINR(r.closing_value)}</strong> },
          ], finData.raw_materials)}
          {simpleTable('Finished Goods Valuation', [
            { key: 'code', label: 'Code' },
            { key: 'name', label: 'Finished Good' },
            { key: 'total_in', label: 'In', align: 'right' },
            { key: 'total_out', label: 'Out', align: 'right' },
            { key: 'closing_qty', label: 'Closing Qty', align: 'right', render: (r) => `${r.closing_qty} ${r.unit}` },
            { key: 'weighted_avg_cost', label: 'Mfg Unit Cost', align: 'right', render: (r) => formatINR(r.weighted_avg_cost) },
            { key: 'closing_value', label: 'Closing Value', align: 'right', render: (r) => <strong>{formatINR(r.closing_value)}</strong> },
          ], finData.finished_goods)}
        </div>
      )}

      {/* PRESERVED: OPERATIONAL REPORTS */}
      {tab === 'legacy-reports' && (
        <div className="space-y-4">
          <div className="max-w-xs">
            <select className={selectClass} value={reportType} onChange={(e) => setReportType(e.target.value)}>
              <option value="sales">Sales Invoices Report</option>
              <option value="purchases">Purchase Orders Report</option>
              <option value="qc">QC Inspections Report</option>
              <option value="production">Production Report</option>
              <option value="returns">Returns Report</option>
              <option value="payments">Payments Report</option>
              <option value="adjustments">Financial Adjustments Report</option>
              <option value="deliveries">Deliveries Report</option>
            </select>
          </div>
          <LiveTable columns={reportColumns} rows={rows} loading={loading} error={error} onRefresh={load} />
        </div>
      )}

      {/* PRESERVED: BUSINESS SETTINGS */}
      {tab === 'settings' && (
        <form onSubmit={saveSettings} className="bg-white border border-slate-200 rounded-xl p-6 max-w-xl space-y-4">
          <Field label="Business Name" required><input className={inputClass} required value={tenantForm.business_name} onChange={(e) => setTenantForm({ ...tenantForm, business_name: e.target.value })} /></Field>
          <Field label="Phone" required><input type="tel" maxLength={10} inputMode="numeric" className={inputClass} required value={tenantForm.phone} onChange={(e) => setTenantForm({ ...tenantForm, phone: sanitizePhone(e.target.value) })} /></Field>
          <Field label="GSTIN"><input className={inputClass} value={tenantForm.GSTIN} onChange={(e) => setTenantForm({ ...tenantForm, GSTIN: e.target.value.toUpperCase() })} /></Field>
          <Field label="PAN"><input className={inputClass} value={tenantForm.PAN} onChange={(e) => setTenantForm({ ...tenantForm, PAN: e.target.value.toUpperCase() })} /></Field>
          {can('settings:manage') && <Button type="submit" variant="primary"><Save className="w-4 h-4" /> Save Settings</Button>}
        </form>
      )}

      {/* PRESERVED: AUDIT HISTORY */}
      {tab === 'audit' && <LiveTable columns={auditColumns} rows={rows} loading={loading} error={error} onRefresh={load} />}

      <Modal open={Boolean(viewAudit)} onClose={() => setViewAudit(null)} title={`Audit Entry — ${viewAudit ? shortId(viewAudit.record_id) : ''}`} width="max-w-lg">
        {viewAudit && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Timestamp</p><p className="font-semibold text-slate-700 mt-0.5">{formatDate(viewAudit.created_at)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Module</p><p className="font-bold text-[#0F1E36] mt-0.5">{viewAudit.module}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Action</p><p className="font-semibold text-[#17523F] mt-0.5">{viewAudit.action}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">User ID</p><p className="font-mono text-slate-700 mt-0.5">{shortId(viewAudit.user_id)}</p></div>
              <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Record ID</p><p className="font-mono text-[#174236] mt-0.5 break-all">{viewAudit.record_id}</p></div>
            </div>
            <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => setViewAudit(null)}>Close</Button></div>
          </div>
        )}
      </Modal>
    </div>
  );
}
