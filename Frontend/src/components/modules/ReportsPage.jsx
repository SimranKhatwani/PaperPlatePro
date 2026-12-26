import React, { useMemo, useState, useEffect } from 'react';
import { Download, RotateCcw, Plus, Trash2 } from 'lucide-react';
import { useErp } from '../../context/ErpContext.jsx';
import { Button, Field, inputClass, KpiCard, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { DataTable } from '../ui/DataTable.jsx';
import { RolesPermissionsPanel } from './RolesPermissionsPanel.jsx';
import { buildHsnTaxSummary, exportToCSV, formatDate, formatINR, formatQty, INDIAN_STATES, round2, todayISO } from '../../utils/calculations.js';

export function ReportsPage() {
  const { db, kpis, updateSettings, saveRecord, deleteRecord, assignUserRole, askConfirm, resetDemoData, toast, can } = useErp();
  const [tab, setTab] = useState('gst');
  const [profileForm, setProfileForm] = useState({ ...db.business });
  const [invSetForm, setInvSetForm] = useState({ ...db.invoiceSettings });
  const [userOpen, setUserOpen] = useState(false);
  const roleOptions = db.roles || [];
  const [userForm, setUserForm] = useState({ name: '', email: '', role: roleOptions[2]?.name || roleOptions[0]?.name || 'Admin', status: 'Active', lastActive: todayISO() });

  useEffect(() => {
    setProfileForm({ ...db.business });
    setInvSetForm({ ...db.invoiceSettings });
  }, [db.business, db.invoiceSettings]);

  const activeInvoices = useMemo(() => db.salesInvoices.filter((i) => i.status !== 'Cancelled'), [db.salesInvoices]);
  const activePurchases = useMemo(() => db.purchases.filter((p) => p.status !== 'Cancelled'), [db.purchases]);

  const gstOutput = useMemo(() => {
    const cgst = round2(activeInvoices.reduce((s, i) => s + Number(i.cgstTotal || 0), 0));
    const sgst = round2(activeInvoices.reduce((s, i) => s + Number(i.sgstTotal || 0), 0));
    const igst = round2(activeInvoices.reduce((s, i) => s + Number(i.igstTotal || 0), 0));
    return { cgst, sgst, igst, total: round2(cgst + sgst + igst) };
  }, [activeInvoices]);

  const gstInput = useMemo(() => {
    const cgst = round2(activePurchases.reduce((s, p) => s + Number(p.cgstTotal || 0), 0));
    const sgst = round2(activePurchases.reduce((s, p) => s + Number(p.sgstTotal || 0), 0));
    const igst = round2(activePurchases.reduce((s, p) => s + Number(p.igstTotal || 0), 0));
    return { cgst, sgst, igst, total: round2(cgst + sgst + igst) };
  }, [activePurchases]);

  const hsnOutSummary = useMemo(() => {
    const allItems = activeInvoices.flatMap((inv) =>
      (inv.items || []).map((it) => ({ ...it }))
    );
    return buildHsnTaxSummary(allItems, false).map((r) => {
      // accurate mix total
      const matching = allItems.filter((it) => (it.hsn || '4823') === r.hsn && Number(it.gstRate || 0) === r.gstRate);
      return {
        ...r,
        cgstAmount: round2(matching.reduce((s, it) => s + Number(it.cgstAmount || 0), 0)),
        sgstAmount: round2(matching.reduce((s, it) => s + Number(it.sgstAmount || 0), 0)),
        igstAmount: round2(matching.reduce((s, it) => s + Number(it.igstAmount || 0), 0)),
        totalTax: round2(matching.reduce((s, it) => s + Number(it.totalTax || 0), 0)),
      };
    });
  }, [activeInvoices]);

  const expByCat = useMemo(() => {
    const map = {};
    db.expenses.forEach((e) => {
      map[e.categoryName] = round2((map[e.categoryName] || 0) + Number(e.amount || 0));
    });
    return Object.entries(map).map(([name, amount]) => ({ name, amount }));
  }, [db.expenses]);

  const salesTaxable = round2(activeInvoices.reduce((s, i) => s + Number(i.taxableTotal || 0), 0));
  const purTaxable = round2(activePurchases.reduce((s, p) => s + Number(p.taxableTotal || 0), 0));
  const grossProfit = round2(salesTaxable - kpis.salesReturnsVal - (purTaxable - kpis.purchaseReturnsVal));
  const netProfit = round2(grossProfit - kpis.totalExpenses);

  const tabs = [
    { id: 'sales', label: 'Sales Report' },
    { id: 'purchases', label: 'Purchase Report' },
    { id: 'stock', label: 'Stock Report' },
    { id: 'production', label: 'Production & Wastage' },
    { id: 'gst', label: 'GST Reports' },
    { id: 'pnl', label: 'Profit & Loss' },
    { id: 'profile', label: 'Business Profile' },
    { id: 'invoiceSettings', label: 'Invoice Settings' },
    { id: 'users', label: 'Users', count: db.users.length },
    { id: 'roles', label: 'Roles & Permissions', count: roleOptions.length },
    { id: 'audit', label: 'Audit Logs', count: db.auditLogs.length },
  ];

  const handleReset = async () => {
    const ok = await askConfirm({
      title: 'Reset All Demo Data?',
      message: 'This will restore Shree Balaji Paper Products (FY 2026–27) back to its original clean demo dataset. Any custom entries will be replaced.',
      confirmLabel: 'Reset Demo Data',
      danger: true,
    });
    if (ok) {
      resetDemoData();
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Administration"
        subtitle="GST summaries, Profit & Loss, stock valuation, business configuration, users, roles, and audit logs."
        actions={
          can('reports', 'delete') ? (
            <Button variant="dangerOutline" size="sm" onClick={handleReset}>
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Demo Data
            </Button>
          ) : null
        }
      />

      <SectionTabs tabs={tabs} active={tab} onChange={setTab} />

      {/* SALES REPORT */}
      {tab === 'sales' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <KpiCard label="Gross Sales (Incl. GST)" value={formatINR(kpis.grossSales)} subtext={`${activeInvoices.length} active invoices`} />
            <KpiCard label="Taxable Sales" value={formatINR(salesTaxable)} />
            <KpiCard label="Sales Returns" value={formatINR(kpis.salesReturnsVal)} />
            <KpiCard label="Net Sales" value={formatINR(kpis.netSales)} tone="accent" />
          </div>
          <DataTable
            columns={[
              { key: 'number', label: 'Invoice No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
              { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
              { key: 'customerName', label: 'Customer' },
              { key: 'customerState', label: 'Place of Supply' },
              { key: 'taxableTotal', label: 'Taxable', align: 'right', render: (r) => <span className="tabular-nums">{formatINR(r.taxableTotal)}</span> },
              { key: 'taxTotal', label: 'GST', align: 'right', render: (r) => <span className="tabular-nums">{formatINR(r.taxTotal)}</span> },
              { key: 'grandTotal', label: 'Total', align: 'right', render: (r) => <span className="tabular-nums font-semibold">{formatINR(r.grandTotal)}</span> },
              { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
            ]}
            data={activeInvoices}
            searchKeys={['number', 'customerName', 'customerState']}
            toolbarRight={
              <Button variant="secondary" size="sm" onClick={() => { exportToCSV('sales_report.csv', ['Invoice No', 'Date', 'Customer', 'State', 'Taxable', 'GST', 'Grand Total', 'Paid'], activeInvoices.map((i) => [i.number, i.date, i.customerName, i.customerState, i.taxableTotal, i.taxTotal, i.grandTotal, i.paidAmount])); toast('Sales report CSV exported.', 'success'); }}>
                <Download className="w-3.5 h-3.5" /> Export CSV
              </Button>
            }
          />
        </div>
      )}

      {/* PURCHASE REPORT */}
      {tab === 'purchases' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <KpiCard label="Gross Purchases" value={formatINR(kpis.grossPurchases)} />
            <KpiCard label="Taxable Purchases" value={formatINR(purTaxable)} />
            <KpiCard label="Purchase Returns" value={formatINR(kpis.purchaseReturnsVal)} />
            <KpiCard label="Total Payables Due" value={formatINR(kpis.totalPayable)} tone="warning" />
          </div>
          <DataTable
            columns={[
              { key: 'number', label: 'Bill No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
              { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
              { key: 'supplierName', label: 'Supplier' },
              { key: 'supplierState', label: 'State' },
              { key: 'taxableTotal', label: 'Taxable', align: 'right', render: (r) => <span className="tabular-nums">{formatINR(r.taxableTotal)}</span> },
              { key: 'taxTotal', label: 'Input GST', align: 'right', render: (r) => <span className="tabular-nums">{formatINR(r.taxTotal)}</span> },
              { key: 'grandTotal', label: 'Total', align: 'right', render: (r) => <span className="tabular-nums font-semibold">{formatINR(r.grandTotal)}</span> },
            ]}
            data={activePurchases}
            searchKeys={['number', 'supplierName', 'supplierState']}
            toolbarRight={
              <Button variant="secondary" size="sm" onClick={() => { exportToCSV('purchase_report.csv', ['Purchase No', 'Date', 'Supplier', 'Taxable', 'GST', 'Total', 'Paid'], activePurchases.map((p) => [p.number, p.date, p.supplierName, p.taxableTotal, p.taxTotal, p.grandTotal, p.paidAmount])); toast('Purchase report CSV exported.', 'success'); }}>
                <Download className="w-3.5 h-3.5" /> Export CSV
              </Button>
            }
          />
        </div>
      )}

      {/* STOCK REPORT */}
      {tab === 'stock' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <KpiCard label="Raw Material Value" value={formatINR(kpis.rawMaterialStockValue)} />
            <KpiCard label="Packaging Value" value={formatINR(kpis.packagingStockValue)} />
            <KpiCard label="Finished Goods Value" value={formatINR(kpis.finishedGoodsStockValue)} tone="accent" />
          </div>
          <DataTable
            columns={[
              { key: 'sku', label: 'SKU', cellClassName: 'font-mono text-[12.5px]' },
              { key: 'name', label: 'Item Name', render: (r) => <span className="font-medium text-[#0F1E36]">{r.name}</span> },
              { key: 'bucket', label: 'Category' },
              { key: 'qty', label: 'On Hand', align: 'right', render: (r) => <span className="tabular-nums font-semibold">{formatQty(r.qty, r.unit)}</span> },
              { key: 'rate', label: 'Valuation Rate', align: 'right', render: (r) => <span className="tabular-nums">{formatINR(r.rate)}</span> },
              { key: 'value', label: 'Total Value', align: 'right', render: (r) => <span className="tabular-nums font-semibold">{formatINR(r.value)}</span> },
            ]}
            data={[
              ...db.rawMaterials.map((m) => ({ id: m.id, sku: m.sku, name: m.name, bucket: m.stockType === 'packaging' ? 'Packaging' : 'Raw Material', qty: m.stock, unit: m.unit, rate: m.avgRate, value: round2(m.stock * m.avgRate) })),
              ...db.finishedProducts.map((p) => ({ id: p.id, sku: p.sku, name: p.name, bucket: 'Finished Goods', qty: p.packedStock, unit: p.packUnit, rate: p.sellingPrice, value: round2(p.packedStock * p.sellingPrice) })),
            ]}
            searchKeys={['sku', 'name', 'bucket']}
          />
        </div>
      )}

      {/* PRODUCTION & WASTAGE REPORT */}
      {tab === 'production' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <KpiCard label="Total Good Output" value={formatQty(kpis.totalProducedPcs, 'Pcs')} tone="accent" />
            <KpiCard label="Total Wastage & Rejects" value={formatQty(kpis.totalWastagePcs, 'Pcs')} tone="warning" />
            <KpiCard label="Total Packed" value={formatQty(kpis.totalPackedPkts, 'Pkt')} />
          </div>
          <DataTable
            columns={[
              { key: 'batchNo', label: 'Batch No.', cellClassName: 'font-mono text-[12.5px] font-semibold' },
              { key: 'date', label: 'Date', render: (r) => formatDate(r.date) },
              { key: 'productName', label: 'Product' },
              { key: 'plannedQty', label: 'Planned', align: 'right', render: (r) => <span className="tabular-nums">{formatQty(r.plannedQty)}</span> },
              { key: 'producedQty', label: 'Produced', align: 'right', render: (r) => <span className="tabular-nums">{formatQty(r.producedQty)}</span> },
              { key: 'approvedQty', label: 'Approved', align: 'right', render: (r) => <span className="tabular-nums font-semibold text-[#1E5E4B]">{formatQty(r.approvedQty)}</span> },
              { key: 'wastageQty', label: 'Wastage', align: 'right', render: (r) => <span className="tabular-nums text-amber-700">{formatQty(r.wastageQty + r.rejectedQty)}</span> },
              { key: 'status', label: 'Stage', render: (r) => <StatusText status={r.status} /> },
            ]}
            data={db.productionBatches}
            searchKeys={['batchNo', 'productName']}
          />
        </div>
      )}

      {/* GST REPORTS */}
      {tab === 'gst' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <KpiCard label="Output GST (Sales)" value={formatINR(gstOutput.total)} subtext={`CGST ${formatINR(gstOutput.cgst, false)} · SGST ${formatINR(gstOutput.sgst, false)} · IGST ${formatINR(gstOutput.igst, false)}`} />
            <KpiCard label="Input GST Credit (Purchases)" value={formatINR(gstInput.total)} subtext={`CGST ${formatINR(gstInput.cgst, false)} · SGST ${formatINR(gstInput.sgst, false)} · IGST ${formatINR(gstInput.igst, false)}`} tone="accent" />
            <KpiCard label="Net GST Liability" value={formatINR(Math.max(0, round2(gstOutput.total - gstInput.total)))} subtext="Output GST minus Input Credit" tone={gstOutput.total > gstInput.total ? 'warning' : 'accent'} />
            <KpiCard label="Excess Input Credit" value={formatINR(Math.max(0, round2(gstInput.total - gstOutput.total)))} subtext="Carried forward" />
          </div>

          <div className="bg-white border border-[#E2E7EE] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E7EE] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0F1E36]">HSN-wise Outward Supply Summary (GSTR-1 Ready)</h3>
              <Button variant="secondary" size="sm" onClick={() => { exportToCSV('gstr1_hsn_summary.csv', ['HSN', 'GST%', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total Tax'], hsnOutSummary.map((r) => [r.hsn, r.gstRate, r.taxableValue, r.cgstAmount, r.sgstAmount, r.igstAmount, r.totalTax])); toast('HSN summary CSV exported.', 'success'); }}>
                <Download className="w-3.5 h-3.5" /> Export CSV
              </Button>
            </div>
            <table className="w-full text-[13.5px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E7EE]">
                <tr>
                  <th className="px-4 py-2.5 text-left">HSN Code</th>
                  <th className="px-4 py-2.5 text-right">Rate</th>
                  <th className="px-4 py-2.5 text-right">Taxable Value</th>
                  <th className="px-4 py-2.5 text-right">CGST</th>
                  <th className="px-4 py-2.5 text-right">SGST</th>
                  <th className="px-4 py-2.5 text-right">IGST</th>
                  <th className="px-4 py-2.5 text-right">Total Tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {hsnOutSummary.map((r, i) => (
                  <tr key={i}>
                    <td className="px-4 py-2.5 font-mono font-semibold text-[#0F1E36]">{r.hsn}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{r.gstRate}%</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(r.taxableValue)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(r.cgstAmount)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(r.sgstAmount)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(r.igstAmount)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-[#0F1E36]">{formatINR(r.totalTax)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PROFIT & LOSS */}
      {tab === 'pnl' && (
        <div className="bg-white border border-[#E2E7EE] rounded-lg p-6 max-w-2xl">
          <div className="pb-4 border-b border-[#E2E7EE]">
            <h3 className="text-base font-semibold text-[#0F1E36]">Profit &amp; Loss Statement (FY {db.business.financialYear})</h3>
            <p className="text-xs text-slate-500 mt-0.5">Calculated dynamically on taxable revenue, purchases, returns, and operating expenses.</p>
          </div>
          <div className="mt-4 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Revenue from Sales (Taxable)</span>
              <span className="tabular-nums font-medium">{formatINR(salesTaxable)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Less: Sales Returns</span>
              <span className="tabular-nums text-red-700">-{formatINR(kpis.salesReturnsVal)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-100">
              <span className="text-slate-600">Less: Raw Material &amp; Packaging Purchases (Taxable)</span>
              <span className="tabular-nums text-red-700">-{formatINR(purTaxable)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Add: Purchase Returns</span>
              <span className="tabular-nums text-[#1E5E4B]">+{formatINR(kpis.purchaseReturnsVal)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-200 font-semibold text-[#0F1E36]">
              <span>Gross Operating Margin</span>
              <span className="tabular-nums">{formatINR(grossProfit)}</span>
            </div>

            <div className="pt-3">
              <p className="text-xs font-semibold text-slate-500 mb-2">Operating Expenses</p>
              <div className="space-y-1.5 pl-3 text-xs">
                {expByCat.map((e) => (
                  <div key={e.name} className="flex justify-between">
                    <span className="text-slate-600">{e.name}</span>
                    <span className="tabular-nums">{formatINR(e.amount)}</span>
                  </div>
                ))}
                <div className="flex justify-between font-medium pt-1 border-t border-slate-100">
                  <span>Total Expenses</span>
                  <span className="tabular-nums text-red-700">-{formatINR(kpis.totalExpenses)}</span>
                </div>
              </div>
            </div>

            <div className={`flex justify-between items-center mt-4 pt-3 border-t-2 border-[#0F1E36] text-base font-bold ${netProfit >= 0 ? 'text-[#1E5E4B]' : 'text-red-700'}`}>
              <span>Net Profit / (Loss)</span>
              <span className="tabular-nums">{formatINR(netProfit)}</span>
            </div>
          </div>
        </div>
      )}

      {/* BUSINESS PROFILE */}
      {tab === 'profile' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateSettings('business', profileForm, 'Business Profile');
          }}
          className="bg-white border border-[#E2E7EE] rounded-lg p-6 max-w-3xl space-y-4"
        >
          <h3 className="text-base font-semibold text-[#0F1E36]">Business Profile</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Legal Business Name" required className="sm:col-span-2">
              <input className={inputClass} value={profileForm.name || ''} onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })} />
            </Field>
            <Field label="GSTIN" required>
              <input className={`${inputClass} font-mono uppercase`} value={profileForm.gstin || ''} onChange={(e) => setProfileForm({ ...profileForm, gstin: e.target.value.toUpperCase() })} />
            </Field>
            <Field label="PAN" required>
              <input className={`${inputClass} font-mono uppercase`} value={profileForm.pan || ''} onChange={(e) => setProfileForm({ ...profileForm, pan: e.target.value.toUpperCase() })} />
            </Field>
            <Field label="Address" className="sm:col-span-2">
              <input className={inputClass} value={profileForm.address || ''} onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })} />
            </Field>
            <Field label="City">
              <input className={inputClass} value={profileForm.city || ''} onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })} />
            </Field>
            <Field label="State">
              <select className={selectClass} value={profileForm.state || 'Rajasthan'} onChange={(e) => setProfileForm({ ...profileForm, state: e.target.value })}>
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.name}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Pincode">
              <input className={inputClass} value={profileForm.pincode || ''} onChange={(e) => setProfileForm({ ...profileForm, pincode: e.target.value })} />
            </Field>
            <Field label="Financial Year">
              <input className={inputClass} value={profileForm.financialYear || ''} onChange={(e) => setProfileForm({ ...profileForm, financialYear: e.target.value })} />
            </Field>
            <Field label="Phone">
              <input className={inputClass} value={profileForm.phone || ''} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })} />
            </Field>
            <Field label="Email">
              <input className={inputClass} value={profileForm.email || ''} onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })} />
            </Field>
          </div>
          <div className="pt-2 flex justify-end">
            <Button variant="accent" type="submit">Save Business Profile</Button>
          </div>
        </form>
      )}

      {/* INVOICE SETTINGS */}
      {tab === 'invoiceSettings' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateSettings('invoiceSettings', invSetForm, 'Invoice Settings');
          }}
          className="bg-white border border-[#E2E7EE] rounded-lg p-6 max-w-3xl space-y-4"
        >
          <h3 className="text-base font-semibold text-[#0F1E36]">Invoice &amp; PDF Settings</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Invoice Prefix">
              <input className={`${inputClass} font-mono`} value={invSetForm.invoicePrefix || ''} onChange={(e) => setInvSetForm({ ...invSetForm, invoicePrefix: e.target.value })} />
            </Field>
            <Field label="Default Due Days">
              <input type="number" className={inputClass} value={invSetForm.defaultDueDays ?? 15} onChange={(e) => setInvSetForm({ ...invSetForm, defaultDueDays: Number(e.target.value) })} />
            </Field>
            <Field label="Bank Name">
              <input className={inputClass} value={invSetForm.bankName || ''} onChange={(e) => setInvSetForm({ ...invSetForm, bankName: e.target.value })} />
            </Field>
            <Field label="Account Number">
              <input className={`${inputClass} font-mono`} value={invSetForm.accountNo || ''} onChange={(e) => setInvSetForm({ ...invSetForm, accountNo: e.target.value })} />
            </Field>
            <Field label="IFSC Code">
              <input className={`${inputClass} font-mono uppercase`} value={invSetForm.ifsc || ''} onChange={(e) => setInvSetForm({ ...invSetForm, ifsc: e.target.value.toUpperCase() })} />
            </Field>
            <Field label="Branch">
              <input className={inputClass} value={invSetForm.branch || ''} onChange={(e) => setInvSetForm({ ...invSetForm, branch: e.target.value })} />
            </Field>
            <Field label="UPI ID">
              <input className={`${inputClass} font-mono`} value={invSetForm.upiId || ''} onChange={(e) => setInvSetForm({ ...invSetForm, upiId: e.target.value })} />
            </Field>
            <Field label="Signatory Label">
              <input className={inputClass} value={invSetForm.signatoryLabel || ''} onChange={(e) => setInvSetForm({ ...invSetForm, signatoryLabel: e.target.value })} />
            </Field>
            <Field label="Terms & Conditions (printed on PDF)" className="sm:col-span-2">
              <textarea rows={4} className={inputClass} value={invSetForm.terms || ''} onChange={(e) => setInvSetForm({ ...invSetForm, terms: e.target.value })} />
            </Field>
          </div>
          <div className="pt-2 flex justify-end">
            <Button variant="accent" type="submit">Save Invoice Settings</Button>
          </div>
        </form>
      )}

      {/* USERS */}
      {tab === 'users' && (
        <div className="space-y-3">
          {can('reports', 'create') && (
            <div className="flex justify-end">
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setUserForm({
                    name: '',
                    email: '',
                    role: roleOptions.find((r) => r.name !== 'Admin')?.name || roleOptions[0]?.name || 'Admin',
                    status: 'Active',
                    lastActive: todayISO(),
                  });
                  setUserOpen(true);
                }}
              >
                <Plus className="w-3.5 h-3.5" /> Add User
              </Button>
            </div>
          )}
          <DataTable
            columns={[
              { key: 'name', label: 'Name', render: (r) => <span className="font-semibold text-[#0F1E36]">{r.name}</span> },
              { key: 'email', label: 'Email' },
              {
                key: 'role',
                label: 'Role',
                render: (r) =>
                  can('reports', 'edit') ? (
                    <select
                      value={r.role}
                      onChange={(e) => assignUserRole(r.id, e.target.value)}
                      aria-label={`Role for ${r.name}`}
                      className="text-[13px] font-medium bg-[#F8FAFC] border border-[#DCE3EC] rounded-md px-2.5 py-1 text-[#0F1E36] focus:outline-none focus:border-[#2F6F5E] cursor-pointer"
                    >
                      {roleOptions.map((role) => (
                        <option key={role.id} value={role.name}>
                          {role.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span>{r.role}</span>
                  ),
              },
              { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
              { key: 'lastActive', label: 'Last Active', render: (r) => formatDate(r.lastActive) },
              {
                key: 'actions',
                label: 'Action',
                align: 'right',
                render: (r) =>
                  can('reports', 'delete') ? (
                    <button
                      type="button"
                      onClick={async () => {
                        if (db.users.length <= 1) return toast('At least one admin user must remain.', 'error');
                        const ok = await askConfirm({ title: 'Remove User?', message: `Remove ${r.name}?`, confirmLabel: 'Remove', danger: true });
                        if (ok) deleteRecord('users', r.id, 'Administration', 'User');
                      }}
                      className="p-1.5 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : null,
              },
            ]}
            data={db.users}
            searchKeys={['name', 'email', 'role']}
          />
        </div>
      )}

      {/* ROLES & PERMISSIONS */}
      {tab === 'roles' && <RolesPermissionsPanel />}

      {/* AUDIT LOGS */}
      {tab === 'audit' && (
        <DataTable
          columns={[
            { key: 'timestamp', label: 'Timestamp', cellClassName: 'font-mono text-[12.5px] whitespace-nowrap' },
            { key: 'user', label: 'User', render: (r) => <span className="font-medium text-[#0F1E36]">{r.user}</span> },
            { key: 'module', label: 'Module' },
            { key: 'action', label: 'Action' },
            { key: 'reference', label: 'Reference', cellClassName: 'font-mono text-[12.5px]' },
            { key: 'details', label: 'Details' },
          ]}
          data={db.auditLogs}
          searchKeys={['user', 'module', 'action', 'reference', 'details']}
          searchPlaceholder="Search audit trail..."
          pageSize={12}
        />
      )}

      {/* Add User Modal */}
      <Modal
        open={userOpen}
        onClose={() => setUserOpen(false)}
        title="Add Team User"
        width="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setUserOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="add-user-form">Save User</Button>
          </>
        }
      >
        <form
          id="add-user-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!userForm.name.trim() || !userForm.email.trim()) return toast('Name and email are required.', 'error');
            saveRecord('users', userForm, 'Administration', 'User');
            setUserOpen(false);
          }}
          className="space-y-3"
        >
          <Field label="Full Name" required><input className={inputClass} value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} /></Field>
          <Field label="Email" required><input type="email" className={inputClass} value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} /></Field>
          <Field label="Role">
            <select className={selectClass} value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}>
              {roleOptions.map((role) => (
                <option key={role.id} value={role.name}>
                  {role.name}
                </option>
              ))}
            </select>
          </Field>
        </form>
      </Modal>
    </div>
  );
}
