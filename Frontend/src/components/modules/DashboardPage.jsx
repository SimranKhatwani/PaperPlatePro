import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { AlertTriangle, ArrowUpRight, Download, Eye, Plus } from 'lucide-react';
import { useErp } from '../../context/ErpContext.jsx';
import { Button, KpiCard, PageHeader, StatusText } from '../ui/Primitives.jsx';
import { buildMonthlyAnalytics, formatDate, formatINR, formatQty } from '../../utils/calculations.js';
import { downloadInvoicePdf } from '../../utils/invoicePdf.js';

export function DashboardPage({ onNavigate }) {
  const { db, kpis, openInvoicePreview, toast } = useErp();

  const monthlyData = useMemo(() => buildMonthlyAnalytics(db), [db]);

  const recentTx = useMemo(() => {
    const invs = db.salesInvoices.slice(0, 5).map((i) => ({
      id: i.id,
      date: i.date,
      ref: i.number,
      party: i.customerName,
      type: 'GST Invoice',
      amount: i.grandTotal,
      status: i.status,
      isInvoice: true,
      raw: i,
    }));
    const purs = db.purchases.slice(0, 4).map((p) => ({
      id: p.id,
      date: p.date,
      ref: p.number,
      party: p.supplierName,
      type: 'Purchase Bill',
      amount: p.grandTotal,
      status: p.status === 'Cancelled' ? 'Cancelled' : p.paidAmount >= p.grandTotal ? 'Paid' : p.paidAmount > 0 ? 'Partially Paid' : 'Unpaid',
      isInvoice: false,
      raw: p,
    }));
    return [...invs, ...purs]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 8);
  }, [db.salesInvoices, db.purchases]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Executive Dashboard"
        subtitle={`${db.business.name} · ${db.business.city}, ${db.business.state} · FY ${db.business.financialYear}`}
        actions={
          <>
            <Button variant="secondary" onClick={() => onNavigate('production')}>
              Start Batch
            </Button>
            <Button variant="primary" onClick={() => onNavigate('sales')}>
              <Plus className="w-4 h-4" />
              New GST Invoice
            </Button>
          </>
        }
      />

      {/* Top Primary KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          label="Net Sales"
          value={formatINR(kpis.netSales, false)}
          subtext={`${kpis.invoiceCount} active GST invoices`}
          onClick={() => onNavigate('sales')}
        />
        <KpiCard
          label="Net Purchases"
          value={formatINR(kpis.netPurchases, false)}
          subtext={`${kpis.purchaseCount} confirmed bills`}
          onClick={() => onNavigate('purchases')}
        />
        <KpiCard
          label="Operating Expenses"
          value={formatINR(kpis.totalExpenses, false)}
          subtext={`${db.expenses.length} recorded entries`}
          onClick={() => onNavigate('payments')}
        />
        <KpiCard
          label="Estimated Profit"
          value={formatINR(kpis.estimatedProfit, false)}
          subtext="Taxable sales minus purchases & expenses"
          tone={kpis.estimatedProfit >= 0 ? 'accent' : 'danger'}
          onClick={() => onNavigate('reports')}
        />
      </div>

      {/* Secondary Operations KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard
          label="Production Output"
          value={formatQty(kpis.totalProducedPcs, 'Pcs')}
          subtext={`${formatQty(kpis.totalPackedPkts, 'Pkt')} packed · ${kpis.activeBatchCount} active`}
          onClick={() => onNavigate('production')}
        />
        <KpiCard
          label="Finished Goods Stock"
          value={formatINR(kpis.finishedGoodsStockValue, false)}
          subtext={`${formatQty(kpis.finishedGoodsPackets, 'Pkt')} · ${formatQty(kpis.finishedGoodsUnpackedPcs)} loose`}
          onClick={() => onNavigate('inventory')}
        />
        <KpiCard
          label="Outstanding Receivables"
          value={formatINR(kpis.totalReceivable, false)}
          subtext={`Payables: ${formatINR(kpis.totalPayable, false)}`}
          tone={kpis.totalReceivable > 0 ? 'warning' : 'accent'}
          onClick={() => onNavigate('payments')}
        />
        <KpiCard
          label="Low Stock Alerts"
          value={String(kpis.lowStockCount)}
          subtext={`Raw stock value ${formatINR(kpis.rawMaterialStockValue, false)}`}
          tone={kpis.lowStockCount > 0 ? 'warning' : 'accent'}
          onClick={() => onNavigate('inventory')}
        />
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E2E7EE] rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#0F1E36]">Sales vs Purchases</h2>
              <p className="text-[13px] text-slate-500">Monthly totals in INR calculated from live bills &amp; invoices</p>
            </div>
          </div>
          <div className="h-[275px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12.5, fill: '#475569' }} axisLine={{ stroke: '#E2E7EE' }} tickLine={false} />
                <YAxis tick={{ fontSize: 12.5, fill: '#475569' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                <Tooltip
                  formatter={(v) => formatINR(v)}
                  contentStyle={{ borderRadius: '6px', border: '1px solid #E2E7EE', fontSize: '13px' }}
                />
                <Legend wrapperStyle={{ fontSize: '13px' }} />
                <Bar dataKey="sales" name="Sales" fill="#0F1E36" radius={[3, 3, 0, 0]} />
                <Bar dataKey="purchases" name="Purchases" fill="#2F6F5E" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-[#E2E7EE] rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#0F1E36]">Production &amp; Wastage Analytics</h2>
              <p className="text-[13px] text-slate-500">QC approved pieces vs wastage &amp; rejects per month</p>
            </div>
          </div>
          <div className="h-[275px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12.5, fill: '#475569' }} axisLine={{ stroke: '#E2E7EE' }} tickLine={false} />
                <YAxis tick={{ fontSize: 12.5, fill: '#475569' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip
                  formatter={(v) => formatQty(v, 'Pcs')}
                  contentStyle={{ borderRadius: '6px', border: '1px solid #E2E7EE', fontSize: '13px' }}
                />
                <Legend wrapperStyle={{ fontSize: '13px' }} />
                <Bar dataKey="produced" name="Approved Output" fill="#2F6F5E" radius={[3, 3, 0, 0]} />
                <Bar dataKey="wastage" name="Wastage / Rejects" fill="#D97706" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Split: Recent Transactions & Low Stock Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 bg-white border border-[#E2E7EE] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E7EE] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F1E36]">Recent Transactions</h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="inline-flex items-center gap-1 text-[13.5px] font-medium text-[#2F6F5E] hover:underline cursor-pointer"
            >
              View all invoices <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[13.5px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E7EE]">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold text-slate-600">Date</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-600">Ref No.</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-600">Party</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-600">Type</th>
                  <th className="px-4 py-3 text-right font-semibold text-slate-600">Amount</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-600">Status</th>
                  <th className="px-4 py-3 text-right font-semibold text-slate-600">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {recentTx.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#F9FBFD]">
                    <td className="px-4 py-3 tabular-nums whitespace-nowrap text-slate-600">{formatDate(tx.date)}</td>
                    <td className="px-4 py-3 font-mono text-[12.5px] font-semibold text-[#0F1E36] whitespace-nowrap">{tx.ref}</td>
                    <td className="px-4 py-3 text-[#0F1E36] font-medium truncate max-w-[190px]">{tx.party}</td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{tx.type}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-[#0F1E36] whitespace-nowrap">{formatINR(tx.amount)}</td>
                    <td className="px-4 py-3"><StatusText status={tx.status} /></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {tx.isInvoice ? (
                        <div className="inline-flex items-center gap-1">
                          <button type="button" onClick={() => openInvoicePreview(tx.id, false)} className="p-1.5 rounded text-slate-500 hover:text-[#0F1E36] hover:bg-slate-100 cursor-pointer" title="Preview Invoice">
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const cust = db.customers.find((c) => c.id === tx.raw.customerId);
                              downloadInvoicePdf(tx.raw, db.business, db.invoiceSettings, cust);
                              toast(`Downloaded PDF for ${tx.ref}.`, 'success');
                            }}
                            className="p-1.5 rounded text-[#2F6F5E] hover:bg-[#F2F7F5] cursor-pointer"
                            title="Download PDF"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-4 bg-white border border-[#E2E7EE] rounded-lg overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#E2E7EE] flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F1E36]">Low Stock Alerts</h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-[13.5px] font-medium text-[#2F6F5E] hover:underline cursor-pointer"
            >
              Inventory
            </button>
          </div>
          <div className="p-5 space-y-3 flex-1">
            {kpis.lowStockCount === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">All materials and finished products are above minimum threshold.</p>
            ) : (
              [...kpis.lowStockRaw, ...kpis.lowStockFG].slice(0, 6).map((item) => {
                const isRaw = Boolean(item.unit);
                const curr = isRaw ? item.stock : item.packedStock;
                const u = isRaw ? item.unit : item.packUnit;
                return (
                  <div key={item.id} className="flex items-start justify-between gap-3 border-b border-[#EEF2F6] pb-3 last:border-0 last:pb-0">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-[#0F1E36] truncate">{item.name}</p>
                        <p className="text-[12.5px] text-slate-500">Min: {formatQty(item.minStock, u)}</p>
                      </div>
                    </div>
                    <span className="text-[13.5px] font-semibold tabular-nums text-amber-700 whitespace-nowrap">
                      {formatQty(curr, u)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
