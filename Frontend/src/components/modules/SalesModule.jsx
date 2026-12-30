/**
 * @file Module 6: Sales & Billing — Sales Orders, GST Tax Invoices (backend-calculated CGST/SGST/IGST),
 * Customer Outstanding & Customer Receipt Payments.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';

export function SalesModule() {
  const { activeBranchId, can, toast, askConfirm } = useAuth();
  const [tab, setTab] = useState('orders');
  const [rows, setRows] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [soOpen, setSoOpen] = useState(false);
  const [soForm, setSoForm] = useState({ customer_id: '', product_id: '', ordered_qty: '', unit_price: '', gst_rate: 12 });

  const [invOpen, setInvOpen] = useState(false);
  const [invForm, setInvForm] = useState({ customer_id: '', product_id: '', quantity: '', unit_price: '', gst_rate: 12, post_immediately: true });

  const [rcpOpen, setRcpOpen] = useState(false);
  const [rcpForm, setRcpForm] = useState({ customer_id: '', amount: '', payment_mode: 'UPI', invoice_id: '', allocated_amount: '' });

  const loadRefs = useCallback(async () => {
    try {
      const [cRes, pRes, iRes] = await Promise.all([
        api.get('/customers', { params: { limit: 100 } }),
        api.get('/finished-goods', { params: { limit: 100 } }),
        api.get('/sales-invoices', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
      ]);
      setCustomers(extractItems(cRes));
      setProducts(extractItems(pRes));
      setInvoices(extractItems(iRes));
    } catch {
      // handled per tab
    }
  }, [activeBranchId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      if (tab === 'orders') setRows(extractItems(await api.get('/sales-orders', { params })));
      else if (tab === 'invoices') setRows(extractItems(await api.get('/sales-invoices', { params })));
      else if (tab === 'payments') setRows(extractItems(await api.get('/payments', { params: { ...params, payment_type: 'CUSTOMER_RECEIPT' } })));
      else {
        const list = extractItems(await api.get('/customers', { params: { limit: 100 } }));
        const balances = await Promise.all(
          list.map(async (c) => {
            const detail = await api.get(`/customers/${c.customer_id}`);
            return { ...c, ...(detail.data?.balance || {}) };
          })
        );
        setRows(balances);
      }
    } catch (err) {
      setError(err.message);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [tab, activeBranchId]);

  useEffect(() => {
    load();
    loadRefs();
  }, [load, loadRefs]);

  const createSo = async (e) => {
    e.preventDefault();
    try {
      await api.post('/sales-orders', {
        branch_id: activeBranchId,
        customer_id: soForm.customer_id,
        items_embedded: [{ product_id: soForm.product_id, ordered_qty: Number(soForm.ordered_qty), unit_price: Number(soForm.unit_price), gst_rate: Number(soForm.gst_rate) }],
      });
      toast('Sales order created.');
      setSoOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const confirmOrder = async (id) => {
    const ok = await askConfirm({ title: 'Confirm Sales Order?', message: 'Proceed to confirm this order?', confirmLabel: 'Confirm' });
    if (!ok) return;
    try {
      await api.post(`/sales-orders/${id}/confirm`);
      toast('Sales order confirmed.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const createInv = async (e) => {
    e.preventDefault();
    try {
      await api.post('/sales-invoices', {
        branch_id: activeBranchId,
        customer_id: invForm.customer_id,
        post_immediately: invForm.post_immediately,
        items_embedded: [{ product_id: invForm.product_id, quantity: Number(invForm.quantity), unit_price: Number(invForm.unit_price), gst_rate: Number(invForm.gst_rate) }],
      });
      toast('Tax invoice created with backend-calculated GST.');
      setInvOpen(false);
      load();
      loadRefs();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const postInvoice = async (id) => {
    const ok = await askConfirm({ title: 'Post Tax Invoice?', message: 'Posted invoices impact customer outstanding balances.', confirmLabel: 'Post Invoice' });
    if (!ok) return;
    try {
      await api.post(`/sales-invoices/${id}/post`);
      toast('Tax invoice posted.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const cancelInvoice = async (id) => {
    const ok = await askConfirm({ title: 'Cancel Invoice?', message: 'Invoices with active payments or returns cannot be cancelled.', confirmLabel: 'Cancel Invoice', danger: true });
    if (!ok) return;
    try {
      await api.post(`/sales-invoices/${id}/cancel`);
      toast('Invoice cancelled.', 'info');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const recordReceipt = async (e) => {
    e.preventDefault();
    try {
      const amt = Number(rcpForm.amount);
      await api.post('/payments', {
        branch_id: activeBranchId,
        payment_type: 'CUSTOMER_RECEIPT',
        customer_id: rcpForm.customer_id,
        amount: amt,
        payment_mode: rcpForm.payment_mode,
        allocations_embedded: rcpForm.invoice_id
          ? [{ document_type: 'SALES_INVOICE', document_id: rcpForm.invoice_id, allocated_amount: Number(rcpForm.allocated_amount || amt) }]
          : [],
      });
      toast('Customer receipt recorded.');
      setRcpOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const customerLabel = (id) => {
    const c = customers.find((x) => x.customer_id === id);
    return c ? `${shortId(c.customer_id, c.customer_code)} — ${c.customer_name}` : shortId(id);
  };

  const columnsMap = {
    orders: [
      { key: 'order_number', label: 'Order #', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.sales_order_id}>{shortId(r.sales_order_id, r.order_number)}</span> },
      { key: 'order_date', label: 'Date', render: (r) => formatDate(r.order_date) },
      { key: 'customer_id', label: 'Customer', render: (r) => customerLabel(r.customer_id) },
      { key: 'total_amount', label: 'Amount', render: (r) => formatINR(r.total_amount) },
      { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
      { key: 'actions', label: 'Actions', render: (r) => r.status === 'DRAFT' && can('sales_orders:approve') ? <Button size="sm" variant="primary" onClick={() => confirmOrder(r.sales_order_id)}>Confirm</Button> : null },
    ],
    invoices: [
      { key: 'invoice_number', label: 'Invoice #', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.invoice_id}>{shortId(r.invoice_id, r.invoice_number)}</span> },
      { key: 'invoice_date', label: 'Date', render: (r) => formatDate(r.invoice_date) },
      { key: 'taxable_amount', label: 'Taxable', render: (r) => formatINR(r.taxable_amount) },
      { key: 'CGST', label: 'CGST', render: (r) => formatINR(r.CGST) },
      { key: 'SGST', label: 'SGST', render: (r) => formatINR(r.SGST) },
      { key: 'IGST', label: 'IGST', render: (r) => formatINR(r.IGST) },
      { key: 'grand_total', label: 'Total', render: (r) => formatINR(r.grand_total) },
      { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) => (
          <div className="flex gap-1.5">
            {r.status === 'DRAFT' && can('invoices:post') && <Button size="sm" variant="primary" onClick={() => postInvoice(r.invoice_id)}>Post</Button>}
            {r.status !== 'CANCELLED' && can('invoices:cancel') && <Button size="sm" variant="dangerOutline" onClick={() => cancelInvoice(r.invoice_id)}>Cancel</Button>}
          </div>
        ),
      },
    ],
    payments: [
      { key: 'payment_date', label: 'Date', render: (r) => formatDate(r.payment_date) },
      { key: 'payment_id', label: 'Payment Code', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.payment_id}>{shortId(r.payment_id)}</span> },
      { key: 'customer_id', label: 'Customer', render: (r) => customerLabel(r.customer_id) },
      { key: 'payment_mode', label: 'Mode' },
      { key: 'amount', label: 'Amount', render: (r) => formatINR(r.amount) },
      { key: 'allocated_amount', label: 'Allocated', render: (r) => formatINR(r.allocated_amount) },
      { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    ],
    outstanding: [
      { key: 'customer_name', label: 'Customer' },
      { key: 'total_invoiced', label: 'Invoiced', render: (r) => formatINR(r.total_invoiced || 0) },
      { key: 'total_received', label: 'Received', render: (r) => formatINR(r.total_received || 0) },
      { key: 'total_sales_returns', label: 'Returns', render: (r) => formatINR(r.total_sales_returns || 0) },
      { key: 'outstanding_balance', label: 'Outstanding', render: (r) => formatINR(r.outstanding_balance || 0) },
    ],
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sales & Billing"
        subtitle="Sales orders, GST tax invoices (backend-calculated), receipts, and customer outstanding."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => { load(); loadRefs(); }}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>
            {tab === 'orders' && can('sales_orders:create') && <Button variant="primary" size="sm" onClick={() => { setSoForm({ customer_id: customers[0]?.customer_id || '', product_id: products[0]?.product_id || '', ordered_qty: '', unit_price: '', gst_rate: 12 }); setSoOpen(true); }}><Plus className="w-3.5 h-3.5" /> New Order</Button>}
            {tab === 'invoices' && can('invoices:create') && <Button variant="primary" size="sm" onClick={() => { setInvForm({ customer_id: customers[0]?.customer_id || '', product_id: products[0]?.product_id || '', quantity: '', unit_price: '', gst_rate: 12, post_immediately: true }); setInvOpen(true); }}><Plus className="w-3.5 h-3.5" /> New Invoice</Button>}
            {(tab === 'payments' || tab === 'outstanding') && can('payments:create') && <Button variant="primary" size="sm" onClick={() => { setRcpForm({ customer_id: customers[0]?.customer_id || '', amount: '', payment_mode: 'UPI', invoice_id: '', allocated_amount: '' }); setRcpOpen(true); }}><Plus className="w-3.5 h-3.5" /> Record Receipt</Button>}
          </div>
        }
      />

      <SectionTabs active={tab} onChange={setTab} tabs={[{ id: 'orders', label: 'Sales Orders' }, { id: 'invoices', label: 'Tax Invoices' }, { id: 'payments', label: 'Receipts' }, { id: 'outstanding', label: 'Customer Outstanding' }]} />
      <LiveTable columns={columnsMap[tab]} rows={rows} loading={loading} error={error} onRefresh={load} />

      <Modal open={soOpen} onClose={() => setSoOpen(false)} title="Create Sales Order">
        <form onSubmit={createSo} className="space-y-3">
          <Field label="Customer" required><select className={selectClass} required value={soForm.customer_id} onChange={(e) => setSoForm({ ...soForm, customer_id: e.target.value })}>{customers.map((c) => <option key={c.customer_id} value={c.customer_id}>{c.customer_name}</option>)}</select></Field>
          <Field label="Finished Good" required><select className={selectClass} required value={soForm.product_id} onChange={(e) => setSoForm({ ...soForm, product_id: e.target.value })}>{products.map((p) => <option key={p.product_id} value={p.product_id}>{p.product_name}</option>)}</select></Field>
          <Field label="Ordered Qty" required><input type="number" step="0.001" required className={inputClass} value={soForm.ordered_qty} onChange={(e) => setSoForm({ ...soForm, ordered_qty: e.target.value })} /></Field>
          <Field label="Unit Price" required><input type="number" step="0.01" required className={inputClass} value={soForm.unit_price} onChange={(e) => setSoForm({ ...soForm, unit_price: e.target.value })} /></Field>
          <Field label="GST Rate %"><input type="number" step="0.01" className={inputClass} value={soForm.gst_rate} onChange={(e) => setSoForm({ ...soForm, gst_rate: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setSoOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Create Order</Button></div>
        </form>
      </Modal>

      <Modal open={invOpen} onClose={() => setInvOpen(false)} title="Create GST Tax Invoice">
        <form onSubmit={createInv} className="space-y-3">
          <Field label="Customer" required><select className={selectClass} required value={invForm.customer_id} onChange={(e) => setInvForm({ ...invForm, customer_id: e.target.value })}>{customers.map((c) => <option key={c.customer_id} value={c.customer_id}>{c.customer_name}</option>)}</select></Field>
          <Field label="Finished Good" required><select className={selectClass} required value={invForm.product_id} onChange={(e) => setInvForm({ ...invForm, product_id: e.target.value })}>{products.map((p) => <option key={p.product_id} value={p.product_id}>{p.product_name}</option>)}</select></Field>
          <Field label="Quantity" required><input type="number" step="0.001" required className={inputClass} value={invForm.quantity} onChange={(e) => setInvForm({ ...invForm, quantity: e.target.value })} /></Field>
          <Field label="Unit Price" required><input type="number" step="0.01" required className={inputClass} value={invForm.unit_price} onChange={(e) => setInvForm({ ...invForm, unit_price: e.target.value })} /></Field>
          <Field label="GST Rate %"><input type="number" step="0.01" className={inputClass} value={invForm.gst_rate} onChange={(e) => setInvForm({ ...invForm, gst_rate: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={invForm.post_immediately} onChange={(e) => setInvForm({ ...invForm, post_immediately: e.target.checked })} /> Post immediately</label>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setInvOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Generate Invoice</Button></div>
        </form>
      </Modal>

      <Modal open={rcpOpen} onClose={() => setRcpOpen(false)} title="Record Customer Receipt">
        <form onSubmit={recordReceipt} className="space-y-3">
          <Field label="Customer" required><select className={selectClass} required value={rcpForm.customer_id} onChange={(e) => setRcpForm({ ...rcpForm, customer_id: e.target.value })}>{customers.map((c) => <option key={c.customer_id} value={c.customer_id}>{c.customer_name}</option>)}</select></Field>
          <Field label="Amount Received" required><input type="number" step="0.01" required className={inputClass} value={rcpForm.amount} onChange={(e) => setRcpForm({ ...rcpForm, amount: e.target.value })} /></Field>
          <Field label="Mode"><select className={selectClass} value={rcpForm.payment_mode} onChange={(e) => setRcpForm({ ...rcpForm, payment_mode: e.target.value })}><option>UPI</option><option>BANK_TRANSFER</option><option>CASH</option><option>CHEQUE</option><option>CARD</option><option>OTHER</option></select></Field>
          <Field label="Allocate to Invoice (optional)"><select className={selectClass} value={rcpForm.invoice_id} onChange={(e) => setRcpForm({ ...rcpForm, invoice_id: e.target.value })}><option value="">Unallocated</option>{invoices.filter((i) => i.status === 'POSTED').map((i) => <option key={i.invoice_id} value={i.invoice_id}>{i.invoice_number} ({formatINR(i.grand_total)})</option>)}</select></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setRcpOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Save Receipt</Button></div>
        </form>
      </Modal>
    </div>
  );
}
