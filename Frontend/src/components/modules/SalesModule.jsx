/**
 * @file Module 6: Sales & Billing — Sales Orders, GST Tax Invoices (backend-calculated CGST/SGST/IGST),
 * Customer Outstanding & Customer Receipt Payments.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Download, Eye, Pencil, Plus, Printer, RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';
import { downloadInvoicePdf, printInvoice } from '../../utils/invoiceDocument.js';
import { InvoicePreviewModal } from '../ui/InvoicePreviewModal.jsx';

export function SalesModule() {
  const { activeBranchId, tenant, branches, can, toast, askConfirm } = useAuth();
  const [tab, setTab] = useState('orders');
  const [rows, setRows] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [soOpen, setSoOpen] = useState(false);
  const [editingSo, setEditingSo] = useState(null);
  const [soForm, setSoForm] = useState({ customer_id: '', product_id: '', ordered_qty: '', unit: 'PACK', pieces_per_pack: 1, default_unit_price: 0, unit_price: '', discount_amount: '', gst_rate: 12, expected_delivery_date: '' });

  const computeProductPricing = (fg, targetUnit = '') => {
    if (!fg) return { unit: 'PACK', pieces_per_pack: 1, default_unit_price: 0, gst_rate: 12 };
    const masterUnit = String(fg.selling_unit || fg.unit || 'PCS').toUpperCase();
    const ppp = masterUnit === 'PCS' ? 1 : Math.max(1, Math.floor(Number(fg.pieces_per_pack || 1)));
    const activeUnit = String(targetUnit || masterUnit).toUpperCase();
    const masterPrice = Number(fg.price_per_unit || 0);
    let defaultPrice = masterPrice;
    if (masterPrice > 0 && masterUnit !== 'PCS' && activeUnit === 'PCS' && ppp > 1) {
      defaultPrice = Number((masterPrice / ppp).toFixed(2));
    }
    return {
      unit: activeUnit,
      pieces_per_pack: ppp,
      default_unit_price: defaultPrice,
      gst_rate: fg.GST_rate !== undefined && fg.GST_rate !== null ? Number(fg.GST_rate) : 12,
    };
  };

  const [invOpen, setInvOpen] = useState(false);
  const [invForm, setInvForm] = useState({ sales_order_id: '', customer_id: '', product_id: '', quantity: '', unit_price: '', gst_rate: 12, post_immediately: true });

  const [rcpOpen, setRcpOpen] = useState(false);
  const [rcpForm, setRcpForm] = useState({ customer_id: '', amount: '', payment_mode: 'UPI', invoice_id: '', allocated_amount: '' });

  const [viewSo, setViewSo] = useState(null);
  const [viewInv, setViewInv] = useState(null);
  const [viewInvDetails, setViewInvDetails] = useState(null);
  const [viewPay, setViewPay] = useState(null);

  const loadRefs = useCallback(async () => {
    try {
      const [cRes, pRes, oRes, iRes] = await Promise.all([
        api.get('/customers', { params: { limit: 100 } }),
        api.get('/finished-goods', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
        api.get('/sales-orders', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
        api.get('/sales-invoices', { params: { branch_id: activeBranchId || undefined, limit: 100 } }),
      ]);
      setCustomers(extractItems(cRes));
      setProducts(extractItems(pRes));
      setOrders(extractItems(oRes));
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

  const openEditSo = (r) => {
    const first = (r.items_embedded || [])[0] || {};
    const matchedFg = products.find((p) => p.product_id === first.product_id);
    const pricing = computeProductPricing(matchedFg, first.unit || matchedFg?.selling_unit || matchedFg?.unit || 'PACK');
    setEditingSo(r);
    setSoForm({
      customer_id: r.customer_id || customers[0]?.customer_id || '',
      product_id: first.product_id || products[0]?.product_id || '',
      ordered_qty: first.ordered_qty !== undefined ? String(first.ordered_qty) : '',
      unit: pricing.unit,
      pieces_per_pack: first.pieces_per_pack || pricing.pieces_per_pack,
      default_unit_price: first.default_unit_price || pricing.default_unit_price,
      unit_price: first.unit_price !== undefined ? String(first.unit_price) : (pricing.default_unit_price > 0 ? String(pricing.default_unit_price) : ''),
      discount_amount: first.discount_amount ? String(first.discount_amount) : '',
      gst_rate: first.gst_rate ?? pricing.gst_rate,
      expected_delivery_date: r.expected_delivery_date ? String(r.expected_delivery_date).slice(0, 10) : '',
    });
    setSoOpen(true);
  };

  const createSo = async (e) => {
    e.preventDefault();
    const rate = Number(soForm.unit_price);
    if (!Number.isFinite(rate) || rate <= 0) {
      toast('Please enter a valid selling rate greater than zero.', 'error');
      return;
    }
    try {
      const payload = {
        customer_id: soForm.customer_id,
        expected_delivery_date: soForm.expected_delivery_date || null,
        items_embedded: [{
          product_id: soForm.product_id,
          ordered_qty: Number(soForm.ordered_qty),
          unit: (soForm.unit || 'PACK').toUpperCase(),
          unit_price: rate,
          discount_amount: Number(soForm.discount_amount || 0),
          gst_rate: Number(soForm.gst_rate),
        }],
      };
      if (editingSo) {
        await api.put(`/sales-orders/${editingSo.sales_order_id}`, payload);
        toast('Sales order updated.');
      } else {
        await api.post('/sales-orders', { branch_id: activeBranchId, ...payload });
        toast('Sales order created.');
      }
      setSoOpen(false);
      setEditingSo(null);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const openInvoicePreview = useCallback(async (inv) => {
    setViewInv(inv);
    setViewInvDetails(null);
    if (!inv?.invoice_id) return;
    try {
      const res = await api.get(`/sales-invoices/${inv.invoice_id}`);
      if (res?.data?.invoice) setViewInv(res.data.invoice);
      setViewInvDetails({
        balance: res?.data?.balance || null,
        customer: res?.data?.customer || null,
        branch: res?.data?.branch || null,
        seller: res?.data?.seller || null,
        salesOrder: res?.data?.sales_order || null,
      });
    } catch {
      // keep existing invoice payload if detail fetch fails
    }
  }, []);

  const invoiceContext = (inv, details = null) => ({
    customer: details?.customer || customers.find((c) => c.customer_id === inv?.customer_id) || null,
    seller: details?.seller || tenant || null,
    branch: details?.branch || (branches || []).find((b) => b.branch_id === inv?.branch_id) || null,
    salesOrder: details?.salesOrder || orders.find((o) => o.sales_order_id === inv?.sales_order_id) || null,
    balance: details?.balance || null,
  });

  const findInvoiceForSo = (salesOrderId) =>
    invoices.find((i) => i.sales_order_id === salesOrderId && i.status !== 'CANCELLED') || null;

  const convertSoToInvoice = async (so) => {
    const existing = findInvoiceForSo(so.sales_order_id);
    if (existing) {
      setViewSo(null);
      setViewInv(existing);
      return;
    }
    const ok = await askConfirm({
      title: `Convert ${so.order_number} to Invoice?`,
      message: 'This will generate and post a GST Tax Invoice using this sales order\'s items.',
      confirmLabel: 'Convert to Invoice',
    });
    if (!ok) return;
    try {
      const items = (so.items_embedded || []).map((i) => ({
        product_id: i.product_id,
        quantity: Number(i.ordered_qty),
        unit_price: Number(i.unit_price),
        gst_rate: Number(i.gst_rate ?? 12),
      }));
      if (items.length === 0) {
        toast('Sales order has no items to invoice.', 'error');
        return;
      }
      const res = await api.post('/sales-invoices', {
        branch_id: so.branch_id || activeBranchId,
        customer_id: so.customer_id,
        sales_order_id: so.sales_order_id,
        post_immediately: true,
        items_embedded: items,
      });
      const created = res?.data?.invoice || res?.data || null;
      const invNum = created?.invoice_number || '';
      toast(`Converted to Tax Invoice${invNum ? ` (${invNum})` : ''}!`);
      setViewSo(null);
      setTab('invoices');
      if (created) openInvoicePreview(created);
      await Promise.all([load(), loadRefs()]);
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
      const linkedSo = invForm.sales_order_id
        ? orders.find((o) => o.sales_order_id === invForm.sales_order_id)
        : null;
      const payloadItems =
        linkedSo && Array.isArray(linkedSo.items_embedded) && linkedSo.items_embedded.length > 1
          ? linkedSo.items_embedded.map((i) => ({
            product_id: i.product_id,
            quantity: Number(i.ordered_qty),
            unit_price: Number(i.unit_price),
            gst_rate: Number(i.gst_rate ?? 12),
          }))
          : [
            {
              product_id: invForm.product_id,
              quantity: Number(invForm.quantity),
              unit_price: Number(invForm.unit_price),
              gst_rate: Number(invForm.gst_rate),
            },
          ];
      const res = await api.post('/sales-invoices', {
        branch_id: linkedSo?.branch_id || activeBranchId,
        customer_id: invForm.customer_id,
        sales_order_id: invForm.sales_order_id || undefined,
        post_immediately: invForm.post_immediately,
        items_embedded: payloadItems,
      });
      const created = res?.data?.invoice || res?.data || null;
      toast(`Tax invoice ${created?.invoice_number ? `(${created.invoice_number}) ` : ''}created with backend-calculated GST.`);
      setInvOpen(false);
      if (created) openInvoicePreview(created);
      await Promise.all([load(), loadRefs()]);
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

  const cancelOrder = async (soId) => {
    const ok = await askConfirm({ title: 'Cancel Sales Order?', message: 'This cannot be undone.', confirmLabel: 'Cancel Order', danger: true });
    if (!ok) return;
    try {
      await api.post(`/sales-orders/${soId}/cancel`);
      toast('Sales order cancelled.', 'info');
      setViewSo(null);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const cancelPayment = async (paymentId) => {
    const ok = await askConfirm({ title: 'Cancel Payment?', message: 'Reverses this receipt allocation from outstanding balances.', confirmLabel: 'Cancel Payment', danger: true });
    if (!ok) return;
    try {
      await api.post(`/payments/${paymentId}/cancel`);
      toast('Payment cancelled.', 'info');
      setViewPay(null);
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
      { key: 'order_number', label: 'Order #', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236] whitespace-nowrap" title={r.sales_order_id}>{shortId(r.sales_order_id, r.order_number)}</span> },
      { key: 'order_date', label: 'Date', render: (r) => <span className="whitespace-nowrap">{formatDate(r.order_date)}</span> },
      { key: 'expected_delivery_date', label: 'Delivery Date', render: (r) => <span className="whitespace-nowrap">{r.expected_delivery_date ? formatDate(r.expected_delivery_date) : '—'}</span> },
      { key: 'customer_id', label: 'Customer', render: (r) => customerLabel(r.customer_id) },
      {
        key: 'qty_unit',
        label: 'Qty & Unit',
        render: (r) => {
          const items = r.items_embedded || [];
          if (items.length === 0) return '—';
          const first = items[0];
          const totalQty = items.reduce((s, i) => s + Number(i.ordered_qty || 0), 0);
          const unit = items.length === 1 ? (first.unit || '') : 'units';
          const showCheck = ['DRAFT', 'CONFIRMED', 'IN_PRODUCTION'].includes(r.status);
          let shortageMsg = null;
          if (showCheck) {
            const fg = products.find((p) => p.product_id === first.product_id);
            if (fg) {
              const masterUnit = String(fg.selling_unit || fg.unit || 'PCS').toUpperCase();
              const lineUnit = String(first.unit || masterUnit).toUpperCase();
              const ppp = Number(first.pieces_per_pack || fg.pieces_per_pack || 1) || 1;
              const availBase = Math.max(0, Number(fg.current_stock || 0));
              const availInLine =
                masterUnit === 'PCS' && lineUnit !== 'PCS'
                  ? Math.floor(availBase / ppp)
                  : masterUnit !== 'PCS' && lineUnit === 'PCS'
                    ? availBase * ppp
                    : availBase;
              const shortage = Math.max(0, Number((Number(first.ordered_qty || 0) - availInLine).toFixed(3)));
              shortageMsg = shortage > 0
                ? <div className="text-[10.5px] font-bold text-red-600 whitespace-nowrap mt-0.5">● {shortage} {lineUnit} less in stock</div>
                : <div className="text-[10.5px] font-semibold text-[#174236] whitespace-nowrap mt-0.5">✓ Sufficient stock</div>;
            }
          }
          return (
            <div className="leading-tight">
              <span className="font-semibold tabular-nums whitespace-nowrap text-[#0F1E36]">
                {totalQty} <span className="text-[11px] font-bold text-[#174236]">{unit}</span>
              </span>
              {shortageMsg}
            </div>
          );
        },
      },
      { key: 'total_amount', label: 'Amount', render: (r) => formatINR(r.total_amount) },
      { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) => (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setViewSo(r)} className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap">
              <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
            </button>
            {!['CANCELLED', 'DELIVERED'].includes(r.status) && can('sales_orders:create') && (
              <button type="button" onClick={() => openEditSo(r)} className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap">
                <Pencil className="w-3 h-3 text-[#2F6F5E]" /> Edit
              </button>
            )}
            {r.status === 'FINISHED' && (() => {
              const linkedInv = findInvoiceForSo(r.sales_order_id);
              if (linkedInv) {
                return (
                  <button
                    type="button"
                    onClick={() => openInvoicePreview(linkedInv)}
                    className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-3 h-3" /> View Invoice
                  </button>
                );
              }
              return can('invoices:create') ? (
                <button
                  type="button"
                  onClick={() => convertSoToInvoice(r)}
                  className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap"
                >
                  Convert to Invoice
                </button>
              ) : null;
            })()}
            {['DRAFT', 'CONFIRMED'].includes(r.status) && can('sales_orders:cancel') && (
              <button type="button" onClick={() => cancelOrder(r.sales_order_id)} className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-red-600 hover:bg-red-50 border border-red-200 cursor-pointer whitespace-nowrap">
                Cancel
              </button>
            )}
          </div>
        ),
      },
    ],
    invoices: [
      {
        key: 'invoice_number',
        label: 'Invoice #',
        render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236] whitespace-nowrap" title={r.invoice_id}>{shortId(r.invoice_id, r.invoice_number)}</span>,
      },
      {
        key: 'sales_order_id',
        label: 'Sales Order',
        render: (r) => {
          const so = orders.find((o) => o.sales_order_id === r.sales_order_id);
          return r.sales_order_id ? (
            <span className="font-mono text-[12px] text-slate-700 whitespace-nowrap">{shortId(r.sales_order_id, so?.order_number)}</span>
          ) : '—';
        },
      },
      { key: 'invoice_date', label: 'Date', render: (r) => <span className="whitespace-nowrap">{formatDate(r.invoice_date)}</span> },
      { key: 'taxable_amount', label: 'Taxable', render: (r) => <span className="tabular-nums whitespace-nowrap">{formatINR(r.taxable_amount)}</span> },
      {
        key: 'tax_amount',
        label: 'GST Tax',
        render: (r) => {
          const cgst = Number(r.CGST || 0);
          const sgst = Number(r.SGST || 0);
          const igst = Number(r.IGST || 0);
          const totalTax = cgst + sgst + igst;
          const tip = igst > 0 ? `IGST: ${formatINR(igst)}` : `CGST: ${formatINR(cgst)} | SGST: ${formatINR(sgst)}`;
          return (
            <span className="tabular-nums whitespace-nowrap" title={tip}>
              {formatINR(totalTax)}
            </span>
          );
        },
      },
      { key: 'grand_total', label: 'Total', render: (r) => <span className="font-bold text-[#0F1E36] tabular-nums whitespace-nowrap">{formatINR(r.grand_total)}</span> },
      { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) => (
          <div className="flex items-center gap-1 whitespace-nowrap">
            <button type="button" onClick={() => openInvoicePreview(r)} className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap">
              <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
            </button>
            <button type="button" onClick={() => printInvoice(r, invoiceContext(r))} title="Print Invoice" aria-label="Print Invoice" className="inline-flex items-center justify-center w-[28px] h-[28px] rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer">
              <Printer className="w-3.5 h-3.5 text-[#2F6F5E]" />
            </button>
            <button type="button" onClick={() => downloadInvoicePdf(r, invoiceContext(r))} title="Download PDF" aria-label="Download PDF" className="inline-flex items-center justify-center w-[28px] h-[28px] rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer">
              <Download className="w-3.5 h-3.5 text-[#2F6F5E]" />
            </button>
            {r.status === 'DRAFT' && can('invoices:post') && (
              <button type="button" onClick={() => postInvoice(r.invoice_id)} className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap">
                Post
              </button>
            )}
            {r.status !== 'CANCELLED' && can('invoices:cancel') && (
              <button type="button" onClick={() => cancelInvoice(r.invoice_id)} className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-red-600 hover:bg-red-50 border border-red-200 cursor-pointer whitespace-nowrap">
                Cancel
              </button>
            )}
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
      {
        key: 'actions',
        label: 'Actions',
        render: (r) => (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setViewPay(r)} className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap">
              <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
            </button>
            {r.status !== 'CANCELLED' && can('payments:cancel') && (
              <button type="button" onClick={() => cancelPayment(r.payment_id)} className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-red-600 hover:bg-red-50 border border-red-200 cursor-pointer whitespace-nowrap">
                Cancel
              </button>
            )}
          </div>
        ),
      },
    ],
    outstanding: [
      { key: 'customer_name', label: 'Customer' },
      { key: 'total_invoiced', label: 'Invoiced', render: (r) => formatINR(r.total_invoiced || 0) },
      { key: 'total_received', label: 'Received', render: (r) => formatINR(r.total_received || 0) },
      { key: 'total_sales_returns', label: 'Returns', render: (r) => formatINR(r.total_sales_returns || 0) },
      { key: 'outstanding_balance', label: 'Outstanding', render: (r) => formatINR(r.outstanding_balance || 0) },
      {
        key: 'actions',
        label: 'Action',
        render: (r) =>
          can('payments:create') ? (
            <button type="button" onClick={() => { setRcpForm({ customer_id: r.customer_id, amount: r.outstanding_balance > 0 ? String(r.outstanding_balance) : '', payment_mode: 'UPI', invoice_id: '', allocated_amount: '' }); setRcpOpen(true); }} className="inline-flex items-center justify-center h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white cursor-pointer whitespace-nowrap">
              Record Receipt
            </button>
          ) : null,
      },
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
            {tab === 'orders' && can('sales_orders:create') && <Button variant="primary" size="sm" onClick={() => {
              setEditingSo(null);
              const firstFg = products[0];
              const pr = computeProductPricing(firstFg);
              setSoForm({
                customer_id: customers[0]?.customer_id || '',
                product_id: firstFg?.product_id || '',
                ordered_qty: '',
                unit: pr.unit,
                pieces_per_pack: pr.pieces_per_pack,
                default_unit_price: pr.default_unit_price,
                unit_price: pr.default_unit_price > 0 ? String(pr.default_unit_price) : '',
                discount_amount: '',
                gst_rate: pr.gst_rate,
                expected_delivery_date: '',
              });
              setSoOpen(true);
            }}><Plus className="w-3.5 h-3.5" /> New Order</Button>}
            {tab === 'invoices' && can('invoices:create') && <Button variant="primary" size="sm" onClick={() => { setInvForm({ sales_order_id: '', customer_id: customers[0]?.customer_id || '', product_id: products[0]?.product_id || '', quantity: '', unit_price: '', gst_rate: 12, post_immediately: true }); setInvOpen(true); }}><Plus className="w-3.5 h-3.5" /> New Invoice</Button>}
            {(tab === 'payments' || tab === 'outstanding') && can('payments:create') && <Button variant="primary" size="sm" onClick={() => { setRcpForm({ customer_id: customers[0]?.customer_id || '', amount: '', payment_mode: 'UPI', invoice_id: '', allocated_amount: '' }); setRcpOpen(true); }}><Plus className="w-3.5 h-3.5" /> Record Receipt</Button>}
          </div>
        }
      />

      <SectionTabs active={tab} onChange={setTab} tabs={[{ id: 'orders', label: 'Sales Orders' }, { id: 'invoices', label: 'Tax Invoices' }, { id: 'payments', label: 'Receipts' }, { id: 'outstanding', label: 'Customer Outstanding' }]} />
      <LiveTable columns={columnsMap[tab]} rows={rows} loading={loading} error={error} onRefresh={load} />

      <Modal open={soOpen} onClose={() => { setSoOpen(false); setEditingSo(null); }} title={editingSo ? `Edit Sales Order — ${shortId(editingSo.sales_order_id, editingSo.order_number)}` : 'Create Sales Order'}>
        <form onSubmit={createSo} className="space-y-3">
          <Field label="Customer" required><select className={selectClass} required value={soForm.customer_id} onChange={(e) => setSoForm({ ...soForm, customer_id: e.target.value })}>{customers.map((c) => <option key={c.customer_id} value={c.customer_id}>{c.customer_name}</option>)}</select></Field>
          <Field label="Finished Good" required>
            <select
              className={selectClass}
              required
              value={soForm.product_id}
              onChange={(e) => {
                const pid = e.target.value;
                const fg = products.find((p) => p.product_id === pid);
                const pr = computeProductPricing(fg);
                setSoForm({
                  ...soForm,
                  product_id: pid,
                  unit: pr.unit,
                  pieces_per_pack: pr.pieces_per_pack,
                  default_unit_price: pr.default_unit_price,
                  unit_price: pr.default_unit_price > 0 ? String(pr.default_unit_price) : '',
                  gst_rate: pr.gst_rate,
                });
              }}
            >
              {products.map((p) => (
                <option key={p.product_id} value={p.product_id}>
                  {p.product_name}{p.selling_unit || p.unit ? ` (${p.selling_unit || p.unit})` : ''}{Number(p.price_per_unit || 0) > 0 ? ` — ${formatINR(p.price_per_unit)}/${p.selling_unit || p.unit || 'PCS'}` : ''}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-[1fr_140px] gap-3">
            <Field label="Ordered Qty" required>
              <input type="number" step="0.001" min="0.001" required className={inputClass} value={soForm.ordered_qty} onChange={(e) => setSoForm({ ...soForm, ordered_qty: e.target.value })} />
            </Field>
            <Field label="Unit" required>
              <select
                className={selectClass}
                required
                value={soForm.unit}
                onChange={(e) => {
                  const nextUnit = e.target.value;
                  const fg = products.find((p) => p.product_id === soForm.product_id);
                  const pr = computeProductPricing(fg, nextUnit);
                  setSoForm({
                    ...soForm,
                    unit: nextUnit,
                    pieces_per_pack: pr.pieces_per_pack,
                    default_unit_price: pr.default_unit_price,
                    unit_price: pr.default_unit_price > 0 ? String(pr.default_unit_price) : '',
                  });
                }}
              >
                <option value="PACK">PACK</option>
                <option value="BOX">BOX</option>
                <option value="PCS">PCS</option>
                <option value="KG">KG</option>
                <option value="CARTON">CARTON</option>
                <option value="ROLL">ROLL</option>
                <option value="DOZEN">DOZEN</option>
                <option value="SET">SET</option>
                <option value="BUNDLE">BUNDLE</option>
                <option value="UNIT">UNIT</option>
              </select>
            </Field>
          </div>
          {(() => {
            const defRate = Number(soForm.default_unit_price || 0);
            const curRate = Number(soForm.unit_price || 0);
            const isOverride = defRate > 0 && curRate > 0 && Math.abs(curRate - defRate) > 0.005;
            const qty = Math.max(0, Number(soForm.ordered_qty || 0));
            const disc = Math.max(0, Number(soForm.discount_amount || 0));
            const gst = Math.max(0, Number(soForm.gst_rate || 0));
            const gross = qty * curRate;
            const taxable = Math.max(0, gross - disc);
            const gstAmt = (taxable * gst) / 100;
            const grandTotal = taxable + gstAmt;
            const totalPcs = soForm.unit === 'PCS' ? qty : qty * Number(soForm.pieces_per_pack || 1);
            return (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Field
                    label={`Rate / ${soForm.unit || 'UNIT'} (₹)`}
                    required
                    hint={defRate > 0 ? `Default: ${formatINR(defRate)}/${soForm.unit}` : 'No default price'}
                  >
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      placeholder="Enter rate"
                      className={`${inputClass} ${defRate <= 0 && !soForm.unit_price ? 'border-amber-400' : ''}`}
                      value={soForm.unit_price}
                      onChange={(e) => setSoForm({ ...soForm, unit_price: e.target.value })}
                    />
                  </Field>
                  <Field label="Discount (₹)">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={gross > 0 ? gross : undefined}
                      placeholder="0.00"
                      className={inputClass}
                      value={soForm.discount_amount}
                      onChange={(e) => setSoForm({ ...soForm, discount_amount: e.target.value })}
                    />
                  </Field>
                  <Field label="GST Rate %">
                    <input type="number" step="0.01" min="0" max="100" className={inputClass} value={soForm.gst_rate} onChange={(e) => setSoForm({ ...soForm, gst_rate: e.target.value })} />
                  </Field>
                </div>

                {defRate <= 0 && !soForm.unit_price && (
                  <p className="text-[11.5px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                    No selling price is configured for this Finished Good. Please enter a rate manually.
                  </p>
                )}

                {isOverride && (
                  <p className="text-[11.5px] font-semibold text-[#174236] bg-[#EEF6F3] border border-[#C0E1D2] rounded-lg px-3 py-1.5">
                    Manual rate override applied ({formatINR(defRate)}/{soForm.unit} → {formatINR(curRate)}/{soForm.unit}). Logged in audit history on save.
                  </p>
                )}

                {qty > 0 && (() => {
                  const selectedFg = products.find((p) => p.product_id === soForm.product_id);
                  const masterUnit = String(selectedFg?.selling_unit || selectedFg?.unit || 'PCS').toUpperCase();
                  const ppp = masterUnit === 'PCS' ? 1 : Math.max(1, Math.floor(Number(selectedFg?.pieces_per_pack || 1)));
                  const availBase = Math.max(0, Number(selectedFg?.current_stock || 0));
                  const availInOrderUnit =
                    masterUnit === 'PCS' && soForm.unit !== 'PCS'
                      ? Math.floor(availBase / ppp)
                      : masterUnit !== 'PCS' && soForm.unit === 'PCS'
                        ? availBase * ppp
                        : availBase;
                  const shortage = Math.max(0, Number((qty - availInOrderUnit).toFixed(3)));
                  return shortage > 0 ? (
                    <div className="rounded-lg bg-amber-50 border border-amber-300 px-3 py-2 text-[11.5px] text-amber-900 space-y-0.5">
                      <p className="font-bold">Insufficient Finished Goods Stock</p>
                      <p className="tabular-nums">
                        Ordered: <strong>{qty} {soForm.unit}</strong> | Available: <strong>{availInOrderUnit} {soForm.unit}</strong> | Production Required: <strong>{shortage} {soForm.unit}</strong>
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-lg bg-[#EEF6F3] border border-[#C0E1D2] px-3 py-1.5 text-[11.5px] font-semibold text-[#174236]">
                      Stock available ({availInOrderUnit} {soForm.unit} in inventory) — ready to fulfill without production.
                    </div>
                  );
                })()}

                {qty > 0 && curRate > 0 && (
                  <div className="rounded-xl bg-[#F7FAF9] border border-[#DCE5E1] px-3.5 py-2.5 text-[12px] space-y-1">
                    <div className="flex justify-between text-slate-600">
                      <span>Conversion ({qty} {soForm.unit})</span>
                      <span className="font-bold text-[#0F1E36] tabular-nums">{totalPcs} PCS</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Gross ({qty} × {formatINR(curRate)})</span>
                      <span className="tabular-nums">{formatINR(gross)}</span>
                    </div>
                    {disc > 0 && (
                      <div className="flex justify-between text-red-700">
                        <span>Discount</span>
                        <span className="tabular-nums">- {formatINR(disc)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-600">
                      <span>Taxable + GST ({gst}%)</span>
                      <span className="tabular-nums">{formatINR(taxable)} + {formatINR(gstAmt)}</span>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-[#DCE5E1] text-[13.5px] font-extrabold text-[#174236]">
                      <span>Order Total</span>
                      <span className="tabular-nums">{formatINR(grandTotal)}</span>
                    </div>
                  </div>
                )}
              </>
            );
          })()}
          <Field label="Expected Delivery Date"><input type="date" className={inputClass} value={soForm.expected_delivery_date} onChange={(e) => setSoForm({ ...soForm, expected_delivery_date: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => { setSoOpen(false); setEditingSo(null); }}>Cancel</Button><Button variant="primary" type="submit">{editingSo ? 'Update Order' : 'Create Order'}</Button></div>
        </form>
      </Modal>

      <Modal open={invOpen} onClose={() => setInvOpen(false)} title="Create GST Tax Invoice">
        <form onSubmit={createInv} className="space-y-3">
          <Field label="Against Sales Order (optional)">
            <select
              className={selectClass}
              value={invForm.sales_order_id}
              onChange={(e) => {
                const soId = e.target.value;
                const so = orders.find((o) => o.sales_order_id === soId);
                const first = so?.items_embedded?.[0];
                setInvForm({
                  ...invForm,
                  sales_order_id: soId,
                  ...(so ? { customer_id: so.customer_id } : {}),
                  ...(first
                    ? {
                      product_id: first.product_id,
                      quantity: String(first.ordered_qty),
                      unit_price: String(first.unit_price),
                      gst_rate: first.gst_rate ?? 12,
                    }
                    : {}),
                });
              }}
            >
              <option value="">Standalone Invoice</option>
              {orders
                .filter((o) => o.status !== 'CANCELLED')
                .map((o) => (
                  <option key={o.sales_order_id} value={o.sales_order_id}>
                    {o.order_number} — {customerLabel(o.customer_id)} ({o.status})
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Customer" required><select className={selectClass} required value={invForm.customer_id} onChange={(e) => setInvForm({ ...invForm, customer_id: e.target.value })}>{customers.map((c) => <option key={c.customer_id} value={c.customer_id}>{c.customer_name}</option>)}</select></Field>
          <Field label="Finished Good" required><select className={selectClass} required value={invForm.product_id} onChange={(e) => setInvForm({ ...invForm, product_id: e.target.value })}>{products.map((p) => <option key={p.product_id} value={p.product_id}>{p.product_name}</option>)}</select></Field>
          {(() => {
            const linkedSo = invForm.sales_order_id ? orders.find((o) => o.sales_order_id === invForm.sales_order_id) : null;
            const soLine = linkedSo ? (linkedSo.items_embedded || []).find((i) => i.product_id === invForm.product_id) : null;
            const alreadyInvoiced = linkedSo
              ? invoices
                  .filter((inv) => inv.sales_order_id === linkedSo.sales_order_id && inv.status !== 'CANCELLED')
                  .reduce((sum, inv) => {
                    const line = (inv.items_embedded || []).find((l) => l.product_id === invForm.product_id);
                    return sum + Number(line?.quantity || 0);
                  }, 0)
              : 0;
            const maxInvQty = soLine ? Math.max(0, Number(soLine.ordered_qty || 0) - alreadyInvoiced) : null;
            const enteredQty = Number(invForm.quantity || 0);
            const exceeds = maxInvQty !== null && enteredQty > maxInvQty + 0.001;
            return (
              <Field
                label="Quantity"
                required
                hint={maxInvQty !== null ? `Ordered: ${soLine.ordered_qty} | Invoiced: ${alreadyInvoiced} | Max remaining: ${maxInvQty}` : undefined}
              >
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  max={maxInvQty !== null ? maxInvQty : undefined}
                  required
                  className={`${inputClass} ${exceeds ? 'border-red-400 focus:ring-red-200' : ''}`}
                  value={invForm.quantity}
                  onChange={(e) => setInvForm({ ...invForm, quantity: e.target.value })}
                />
                {exceeds && (
                  <p className="text-[11.5px] font-semibold text-red-600 mt-1">
                    Requested quantity ({enteredQty}) exceeds maximum permitted ({maxInvQty}). Reason: Sales Order quantity limit exceeded.
                  </p>
                )}
              </Field>
            );
          })()}
          <Field label="Unit Price" required><input type="number" step="0.01" required className={inputClass} value={invForm.unit_price} onChange={(e) => setInvForm({ ...invForm, unit_price: e.target.value })} /></Field>
          <Field label="GST Rate %"><input type="number" step="0.01" className={inputClass} value={invForm.gst_rate} onChange={(e) => setInvForm({ ...invForm, gst_rate: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={invForm.post_immediately} onChange={(e) => setInvForm({ ...invForm, post_immediately: e.target.checked })} /> Post immediately</label>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setInvOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Generate Invoice</Button></div>
        </form>
      </Modal>

      <Modal open={rcpOpen} onClose={() => setRcpOpen(false)} title="Record Customer Receipt">
        <form onSubmit={recordReceipt} className="space-y-3">
          <Field label="Customer" required><select className={selectClass} required value={rcpForm.customer_id} onChange={(e) => setRcpForm({ ...rcpForm, customer_id: e.target.value })}>{customers.map((c) => <option key={c.customer_id} value={c.customer_id}>{c.customer_name}</option>)}</select></Field>
          <Field
            label="Amount Received"
            required
            hint={(() => {
              const inv = invoices.find((i) => i.invoice_id === rcpForm.invoice_id);
              return inv ? `Max invoice total: ${formatINR(inv.grand_total)}` : undefined;
            })()}
          >
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={(() => {
                const inv = invoices.find((i) => i.invoice_id === rcpForm.invoice_id);
                return inv ? Number(inv.grand_total) : undefined;
              })()}
              required
              className={inputClass}
              value={rcpForm.amount}
              onChange={(e) => setRcpForm({ ...rcpForm, amount: e.target.value })}
            />
          </Field>
          <Field label="Mode"><select className={selectClass} value={rcpForm.payment_mode} onChange={(e) => setRcpForm({ ...rcpForm, payment_mode: e.target.value })}><option>UPI</option><option>BANK_TRANSFER</option><option>CASH</option><option>CHEQUE</option><option>CARD</option><option>OTHER</option></select></Field>
          <Field label="Allocate to Invoice (optional)"><select className={selectClass} value={rcpForm.invoice_id} onChange={(e) => setRcpForm({ ...rcpForm, invoice_id: e.target.value })}><option value="">Unallocated</option>{invoices.filter((i) => i.status === 'POSTED').map((i) => <option key={i.invoice_id} value={i.invoice_id}>{i.invoice_number} ({formatINR(i.grand_total)})</option>)}</select></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setRcpOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Save Receipt</Button></div>
        </form>
      </Modal>
      <Modal open={Boolean(viewSo)} onClose={() => setViewSo(null)} title={`Sales Order — ${viewSo ? shortId(viewSo.sales_order_id, viewSo.order_number) : ''}`} width="max-w-lg">
        {viewSo && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Customer</p><p className="font-bold text-[#0F1E36] mt-0.5">{customerLabel(viewSo.customer_id)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewSo.status} /></div></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Order Date</p><p className="font-semibold text-slate-700 mt-0.5">{formatDate(viewSo.order_date)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Delivery Date</p><p className="font-semibold text-slate-700 mt-0.5">{viewSo.expected_delivery_date ? formatDate(viewSo.expected_delivery_date) : '—'}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Total Amount</p><p className="font-extrabold text-[#17523F] mt-0.5 tabular-nums">{formatINR(viewSo.total_amount)}</p></div>
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-400">Ordered Qty &amp; Unit</p>
                <p className="font-bold text-[#0F1E36] mt-0.5 tabular-nums">
                  {(viewSo.items_embedded || []).map((i) => `${i.ordered_qty} ${i.unit || ''}`).join(', ') || '—'}
                </p>
              </div>
              {['DRAFT', 'CONFIRMED', 'IN_PRODUCTION'].includes(viewSo.status) && (() => {
                const line = (viewSo.items_embedded || [])[0];
                if (!line) return null;
                const fg = products.find((p) => p.product_id === line.product_id);
                if (!fg) return null;
                const masterUnit = String(fg.selling_unit || fg.unit || 'PCS').toUpperCase();
                const lineUnit = String(line.unit || masterUnit).toUpperCase();
                const ppp = Number(line.pieces_per_pack || fg.pieces_per_pack || 1) || 1;
                const availBase = Math.max(0, Number(fg.current_stock || 0));
                const availInLine =
                  masterUnit === 'PCS' && lineUnit !== 'PCS'
                    ? Math.floor(availBase / ppp)
                    : masterUnit !== 'PCS' && lineUnit === 'PCS'
                      ? availBase * ppp
                      : availBase;
                const ordered = Number(line.ordered_qty || 0);
                const shortage = Math.max(0, Number((ordered - availInLine).toFixed(3)));
                return (
                  <div className={`col-span-2 rounded-lg px-3 py-2 text-[12px] font-semibold border ${
                    shortage > 0
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : 'bg-[#EEF6F3] border-[#C0E1D2] text-[#174236]'
                  }`}>
                    {shortage > 0
                      ? `● ${shortage} ${lineUnit} less in stock. ${availInLine} ${lineUnit} available. ${shortage} ${lineUnit} required for production.`
                      : `✓ Sufficient stock available (${availInLine} ${lineUnit} in stock).`}
                  </div>
                );
              })()}
            </div>
            <div className="flex justify-end gap-2">
              {viewSo.status === 'FINISHED' && (() => {
                const linkedInv = findInvoiceForSo(viewSo.sales_order_id);
                if (linkedInv) {
                  return (
                    <Button size="sm" variant="primary" onClick={() => { setViewSo(null); setViewInv(linkedInv); }}>
                      <Eye className="w-3.5 h-3.5" /> View Invoice
                    </Button>
                  );
                }
                return can('invoices:create') ? (
                  <Button size="sm" variant="primary" onClick={() => convertSoToInvoice(viewSo)}>Convert to Invoice</Button>
                ) : null;
              })()}
              {['DRAFT', 'CONFIRMED'].includes(viewSo.status) && can('sales_orders:cancel') && <Button size="sm" variant="dangerOutline" onClick={() => cancelOrder(viewSo.sales_order_id)}>Cancel Order</Button>}
              <Button size="sm" variant="secondary" onClick={() => setViewSo(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>

      <InvoicePreviewModal
        invoice={viewInv}
        context={viewInv ? invoiceContext(viewInv, viewInvDetails) : {}}
        onClose={() => { setViewInv(null); setViewInvDetails(null); }}
        onPost={async (id) => { await postInvoice(id); setViewInv(null); setViewInvDetails(null); }}
        canPost={can('invoices:post')}
      />

      <Modal open={Boolean(viewPay)} onClose={() => setViewPay(null)} title={`Payment — ${viewPay ? shortId(viewPay.payment_id) : ''}`} width="max-w-lg">
        {viewPay && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Customer</p><p className="font-bold text-[#0F1E36] mt-0.5">{customerLabel(viewPay.customer_id)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Status</p><div className="mt-1"><StatusText status={viewPay.status} /></div></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Mode</p><p className="font-semibold text-slate-700 mt-0.5">{viewPay.payment_mode}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Amount</p><p className="font-extrabold text-[#17523F] mt-0.5 tabular-nums">{formatINR(viewPay.amount)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Allocated</p><p className="font-semibold text-slate-700 mt-0.5 tabular-nums">{formatINR(viewPay.allocated_amount)}</p></div>
              <div><p className="text-[11px] font-bold uppercase text-slate-400">Date</p><p className="font-semibold text-slate-700 mt-0.5">{formatDate(viewPay.payment_date)}</p></div>
            </div>
            <div className="flex justify-end gap-2">
              {viewPay.status !== 'CANCELLED' && can('payments:cancel') && <Button size="sm" variant="dangerOutline" onClick={() => cancelPayment(viewPay.payment_id)}>Cancel Payment</Button>}
              <Button size="sm" variant="secondary" onClick={() => setViewPay(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
