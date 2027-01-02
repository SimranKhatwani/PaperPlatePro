/**
 * @file Module 10: Financial Adjustments — Create, post & cancel credit/debit adjustments.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Plus, RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { TransactionContextPanel } from '../ui/TransactionContextPanel.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';

export function FinancialAdjustmentsModule() {
  const { activeBranchId, can, toast, askConfirm } = useAuth();
  const [rows, setRows] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [supplierBalances, setSupplierBalances] = useState({});
  const [grns, setGrns] = useState([]);
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [returnsList, setReturnsList] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [viewAdj, setViewAdj] = useState(null);
  const [form, setForm] = useState({ adjustment_type: 'CUSTOMER_CREDIT', custom_type: '', customer_id: '', supplier_id: '', reference_type: 'SALES_INVOICE', reference_id: '', taxable_amount: '', CGST: 0, SGST: 0, IGST: 0, reason: '' });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const branchParams = { branch_id: activeBranchId || undefined, limit: 100 };
      const [aRes, cRes, sRes, gRes, poRes, iRes, rRes, pRes] = await Promise.all([
        api.get('/financial-adjustments', { params: branchParams }),
        api.get('/customers', { params: { limit: 100 } }),
        api.get('/suppliers', { params: { limit: 100 } }),
        api.get('/grns', { params: branchParams }).catch(() => null),
        api.get('/purchase-orders', { params: branchParams }).catch(() => null),
        api.get('/sales-invoices', { params: branchParams }).catch(() => null),
        api.get('/returns', { params: branchParams }).catch(() => null),
        api.get('/payments', { params: branchParams }).catch(() => null),
      ]);
      const supList = extractItems(sRes);
      setRows(extractItems(aRes));
      setCustomers(extractItems(cRes));
      setSuppliers(supList);
      if (supList.length > 0) {
        const entries = await Promise.all(
          supList.map(async (s) => {
            try {
              const d = await api.get(`/suppliers/${s.supplier_id}`);
              return [s.supplier_id, d.data?.balance || null];
            } catch {
              return [s.supplier_id, null];
            }
          })
        );
        setSupplierBalances(Object.fromEntries(entries));
      } else {
        setSupplierBalances({});
      }
      setGrns(gRes ? extractItems(gRes) : []);
      setPurchaseOrders(poRes ? extractItems(poRes) : []);
      setInvoices(iRes ? extractItems(iRes) : []);
      setReturnsList(rRes ? extractItems(rRes) : []);
      setPayments(pRes ? extractItems(pRes) : []);
    } catch (err) {
      setError(err.message);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [activeBranchId]);

  useEffect(() => {
    load();
  }, [load]);

  const isCustomer = form.adjustment_type.startsWith('CUSTOMER_');
  const isSupplier = form.adjustment_type.startsWith('SUPPLIER_');
  const isPartyAdjustment = isCustomer || isSupplier;

  const handleCreate = async (e) => {
    e.preventDefault();
    const resolvedType =
      form.adjustment_type === 'CUSTOM'
        ? String(form.custom_type || '').trim().toUpperCase().replace(/\s+/g, '_')
        : form.adjustment_type;
    if (!resolvedType || resolvedType.length < 2) {
      toast('Please enter a valid adjustment type.', 'error');
      return;
    }
    try {
      await api.post('/financial-adjustments', {
        branch_id: activeBranchId,
        adjustment_type: resolvedType,
        customer_id: isCustomer ? form.customer_id : null,
        supplier_id: isSupplier ? form.supplier_id : null,
        reference_type: isPartyAdjustment ? form.reference_type : 'GENERAL',
        reference_id: isPartyAdjustment ? form.reference_id : (form.reference_id?.trim() || 'MISC'),
        taxable_amount: Number(form.taxable_amount),
        CGST: Number(form.CGST || 0),
        SGST: Number(form.SGST || 0),
        IGST: Number(form.IGST || 0),
        reason: form.reason,
      });
      toast(isPartyAdjustment ? 'Financial adjustment applied to outstanding balance.' : `${resolvedType.replace(/_/g, ' ')} recorded.`);
      setCreateOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const cancelAdjustment = async (id) => {
    const ok = await askConfirm({ title: 'Cancel Adjustment?', message: 'Cancelled adjustments are excluded from outstanding balances.', confirmLabel: 'Cancel', danger: true });
    if (!ok) return;
    setBusyId(id);
    try {
      await api.post(`/financial-adjustments/${id}/cancel`, {});
      toast('Adjustment cancelled.', 'info');
      setViewAdj(null);
      load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const partyLabel = (r) => {
    if (r.customer_id) {
      const c = customers.find((x) => x.customer_id === r.customer_id);
      return c ? `${shortId(c.customer_id, c.customer_code)} — ${c.customer_name}` : shortId(r.customer_id);
    }
    if (r.supplier_id) {
      const s = suppliers.find((x) => x.supplier_id === r.supplier_id);
      return s ? `${shortId(s.supplier_id, s.supplier_code)} — ${s.supplier_name}` : shortId(r.supplier_id);
    }
    return '—';
  };

  const supplierName = (id) => suppliers.find((x) => x.supplier_id === id)?.supplier_name || '';

  const refLabel = (r) => {
    const id = r.reference_id;
    if (!id) return '—';
    if (r.reference_type === 'GRN') {
      const g = grns.find((x) => x.grn_id === id);
      return g ? g.grn_number : shortId(id);
    }
    if (r.reference_type === 'PO') {
      const p = purchaseOrders.find((x) => x.po_id === id);
      return p ? p.po_number : shortId(id);
    }
    if (r.reference_type === 'SALES_INVOICE') {
      const i = invoices.find((x) => x.invoice_id === id);
      return i ? i.invoice_number : shortId(id);
    }
    if (r.reference_type === 'RETURN') {
      const ret = returnsList.find((x) => x.return_id === id);
      return ret ? ret.return_number : shortId(id);
    }
    if (r.reference_type === 'PAYMENT') {
      return shortId(id);
    }
    return shortId(id);
  };

  const refOptionsForType = (type) => {
    if (type === 'GRN') {
      return grns.map((g) => ({
        value: g.grn_id,
        label: `${g.grn_number}${g.supplier_bill_number ? ` — Bill: ${g.supplier_bill_number}` : ''} (${formatINR(g.bill_amount)})`,
      }));
    }
    if (type === 'PO') {
      return purchaseOrders.map((p) => ({
        value: p.po_id,
        label: `${p.po_number}${supplierName(p.supplier_id) ? ` — ${supplierName(p.supplier_id)}` : ''} (${formatINR(p.total_amount)})`,
      }));
    }
    if (type === 'SALES_INVOICE') {
      return invoices.map((i) => ({
        value: i.invoice_id,
        label: `${i.invoice_number} (${formatINR(i.grand_total)})`,
      }));
    }
    if (type === 'RETURN') {
      return returnsList.map((ret) => ({
        value: ret.return_id,
        label: `${ret.return_number} — ${ret.return_type} (${formatINR(ret.total_amount)})`,
      }));
    }
    if (type === 'PAYMENT') {
      return payments.map((p) => ({
        value: p.payment_id,
        label: `${shortId(p.payment_id)} — ${p.payment_mode} (${formatINR(p.amount)})`,
      }));
    }
    return [];
  };

  const columns = [
    { key: 'adjustment_number', label: 'Adjustment #', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.adjustment_id}>{shortId(r.adjustment_id, r.adjustment_number)}</span> },
    { key: 'adjustment_date', label: 'Date', render: (r) => formatDate(r.adjustment_date) },
    { key: 'adjustment_type', label: 'Type' },
    { key: 'party', label: 'Party', render: (r) => partyLabel(r) },
    { key: 'reference_id', label: 'Reference', render: (r) => <span className="font-mono text-[12.5px] text-slate-700" title={r.reference_id}>{refLabel(r)}</span> },
    { key: 'amount', label: 'Amount', render: (r) => formatINR(r.amount) },
    { key: 'reason', label: 'Reason' },
    {
      key: 'status',
      label: 'Status',
      render: (r) => {
        if (r.status === 'CANCELLED') return <StatusText status="CANCELLED" />;
        const supBal = r.supplier_id ? supplierBalances[r.supplier_id] : null;
        if (supBal && (Number(supBal.total_billed || 0) > 0 || Number(supBal.total_paid || 0) > 0) && Number(supBal.outstanding_balance || 0) <= 0.01) {
          return <StatusText status="PAID" />;
        }
        return <StatusText status={r.status} />;
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewAdj(r)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold leading-none h-[28px] rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
          </button>
          {r.status !== 'CANCELLED' && can('financial_adjustments:cancel') && (
            <button
              type="button"
              disabled={busyId === r.adjustment_id}
              onClick={() => cancelAdjustment(r.adjustment_id)}
              className="inline-flex items-center justify-center px-2.5 py-1 text-[12px] font-semibold leading-none h-[28px] rounded-md bg-white text-red-600 hover:bg-red-50 border border-red-200 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Financial Adjustments"
        subtitle="Customer and supplier credit/debit adjustments with GST breakdown."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>
            {can('financial_adjustments:create') && <Button variant="primary" size="sm" onClick={() => { setForm({ adjustment_type: 'CUSTOMER_CREDIT', custom_type: '', customer_id: customers[0]?.customer_id || '', supplier_id: suppliers[0]?.supplier_id || '', reference_type: 'SALES_INVOICE', reference_id: '', taxable_amount: '', CGST: 0, SGST: 0, IGST: 0, reason: '' }); setCreateOpen(true); }}><Plus className="w-3.5 h-3.5" /> New Adjustment</Button>}
          </div>
        }
      />
      <LiveTable columns={columns} rows={rows} loading={loading} error={error} onRefresh={load} />

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Financial Adjustment">
        <form onSubmit={handleCreate} className="space-y-3">
          <Field label="Type">
            <select className={selectClass} value={form.adjustment_type} onChange={(e) => setForm({ ...form, adjustment_type: e.target.value, reference_id: '' })}>
              <option value="CUSTOMER_CREDIT">CUSTOMER_CREDIT</option>
              <option value="CUSTOMER_DEBIT">CUSTOMER_DEBIT</option>
              <option value="SUPPLIER_CREDIT">SUPPLIER_CREDIT</option>
              <option value="SUPPLIER_DEBIT">SUPPLIER_DEBIT</option>
              <option value="MISCELLANEOUS_EXPENSE">MISCELLANEOUS_EXPENSE</option>
              <option value="CUSTOM">Other (Enter Manually)</option>
            </select>
          </Field>
          {form.adjustment_type === 'CUSTOM' && (
            <Field label="Custom Adjustment / Expense Type" required>
              <input
                className={inputClass}
                required
                placeholder="e.g. ELECTRICITY, FACTORY_RENT, FREIGHT"
                value={form.custom_type}
                onChange={(e) => setForm({ ...form, custom_type: e.target.value })}
              />
            </Field>
          )}
          {isPartyAdjustment && (
            <>
              {isCustomer ? (
                <Field label="Customer" required><select className={selectClass} required value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })}>{customers.map((c) => <option key={c.customer_id} value={c.customer_id}>{c.customer_name}</option>)}</select></Field>
              ) : (
                <Field label="Supplier" required><select className={selectClass} required value={form.supplier_id} onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}>{suppliers.map((s) => <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name}</option>)}</select></Field>
              )}
              <Field label="Reference Type">
                <select
                  className={selectClass}
                  value={form.reference_type}
                  onChange={(e) => setForm({ ...form, reference_type: e.target.value, reference_id: '' })}
                >
                  <option value="SALES_INVOICE">SALES_INVOICE</option>
                  <option value="GRN">GRN</option>
                  <option value="PO">PO (Purchase Order)</option>
                  <option value="RETURN">RETURN</option>
                  <option value="PAYMENT">PAYMENT</option>
                  <option value="GENERAL">GENERAL</option>
                </select>
              </Field>
              {form.reference_type === 'GENERAL' ? (
                <Field label="Reference ID" required>
                  <input className={inputClass} required placeholder="Enter reference note / ID" value={form.reference_id} onChange={(e) => setForm({ ...form, reference_id: e.target.value })} />
                </Field>
              ) : (
                <Field label={`Select ${form.reference_type}`} required>
                  <select className={selectClass} required value={form.reference_id} onChange={(e) => setForm({ ...form, reference_id: e.target.value })}>
                    <option value="">-- Select {form.reference_type} --</option>
                    {refOptionsForType(form.reference_type).map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </Field>
              )}
            </>
          )}
          <Field label={isPartyAdjustment ? 'Taxable Amount' : 'Amount'} required><input type="number" step="0.01" required className={inputClass} value={form.taxable_amount} onChange={(e) => setForm({ ...form, taxable_amount: e.target.value })} /></Field>
          <Field label="Reason" required><input className={inputClass} required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setCreateOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Create</Button></div>
        </form>
      </Modal>
      <Modal open={Boolean(viewAdj)} onClose={() => setViewAdj(null)} title={`Adjustment — ${viewAdj ? shortId(viewAdj.adjustment_id, viewAdj.adjustment_number) : ''}`} width="max-w-xl">
        {viewAdj && (
          <div className="space-y-4">
            <TransactionContextPanel entityType="financial-adjustment" entityId={viewAdj.adjustment_id} />
            <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Type</p><p className="font-bold text-[#0F1E36] mt-0.5">{viewAdj.adjustment_type}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewAdj.status} /></div></div>
              <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Party</p><p className="font-semibold text-slate-700 mt-0.5">{partyLabel(viewAdj)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Reference</p><p className="font-mono font-semibold text-[#174236] mt-0.5">{refLabel(viewAdj)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Total Amount</p><p className="font-extrabold text-[#17523F] mt-0.5 tabular-nums">{formatINR(viewAdj.amount)}</p></div>
              <div className="col-span-2"><p className="text-[11px] font-bold uppercase text-slate-400">Reason</p><p className="text-slate-700 mt-0.5">{viewAdj.reason || '—'}</p></div>
            </div>
            <div className="flex justify-end gap-2">
              {viewAdj.status !== 'CANCELLED' && can('financial_adjustments:cancel') && <Button size="sm" variant="dangerOutline" onClick={() => { setViewAdj(null); cancelAdjustment(viewAdj.adjustment_id); }}>Cancel</Button>}
              <Button size="sm" variant="secondary" onClick={() => setViewAdj(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
