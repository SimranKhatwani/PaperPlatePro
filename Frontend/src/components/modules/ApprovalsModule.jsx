/**
 * @file Approvals Module — Centralized approval queue for Sales Orders (no extra DB collection).
 *  - DRAFT Sales Orders -> Pending
 *  - CONFIRMED / IN_PRODUCTION / FINISHED / PARTIALLY_DELIVERED / DELIVERED -> Approved
 *  - CANCELLED -> Rejected
 * Approve calls POST /api/v1/sales-orders/:id/confirm (auto-creates PENDING Work Order for Production).
 * Reject calls POST /api/v1/sales-orders/:id/cancel (keeps Sales Order status in sync).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, CheckCircle2, Eye, RefreshCw, Search, X } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, CenteredLoader, Modal, PageHeader, StatusText } from '../ui/Primitives.jsx';
import { extractItems } from '../ui/LiveTable.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';
import { convertUnitQty, effectiveConsumptionPerPiece } from '../../utils/yieldCalculator.js';

const APPROVED_SO_STATUSES = ['CONFIRMED', 'IN_PRODUCTION', 'FINISHED', 'PARTIALLY_DELIVERED', 'DELIVERED'];

function mapApprovalStatus(soStatus) {
  if (soStatus === 'DRAFT') return 'PENDING';
  if (soStatus === 'CANCELLED') return 'REJECTED';
  if (APPROVED_SO_STATUSES.includes(soStatus)) return 'APPROVED';
  return 'PENDING';
}

function formatWaiting(dateStr, approvalStatus) {
  if (approvalStatus !== 'PENDING' || !dateStr) return '—';
  const diffMs = Date.now() - new Date(dateStr).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return 'Just now';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h`;
}

function buildApprovalNo(order) {
  const ref = String(order.order_number || order.sales_order_id || '');
  const tail = ref.includes('-') ? ref.split('-').pop() : ref.slice(-5);
  return `APR-${tail}`;
}

export function ApprovalsModule() {
  const { activeBranchId, user, can, toast, askConfirm } = useAuth();
  const [tab, setTab] = useState('PENDING'); // PENDING | APPROVED | REJECTED
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('SALES_ORDER');
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [viewItem, setViewItem] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [oRes, cRes] = await Promise.all([
        api.get('/sales-orders', { params: { branch_id: activeBranchId || undefined, limit: 200 } }),
        api.get('/customers', { params: { limit: 200 } }),
      ]);
      setOrders(extractItems(oRes));
      setCustomers(extractItems(cRes));
    } catch (err) {
      toast(err.message || 'Failed to load approval requests.', 'error');
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const customerMap = useMemo(() => {
    const map = new Map();
    for (const c of customers) map.set(c.customer_id, c);
    return map;
  }, [customers]);

  const allItems = useMemo(() => {
    return orders.map((so) => {
      const cust = customerMap.get(so.customer_id);
      const custName = cust?.customer_name || shortId(so.customer_id);
      const firstItem = (so.items_embedded || [])[0];
      const totalQty = (so.items_embedded || []).reduce((s, i) => s + Number(i.ordered_qty || 0), 0);
      const unitLabel = (so.items_embedded || []).length === 1 && firstItem?.unit ? ` ${firstItem.unit}` : ' units';
      const approvalStatus = mapApprovalStatus(so.status);

      return {
        id: so.sales_order_id,
        approvalNo: buildApprovalNo(so),
        type: 'SALES_ORDER',
        typeLabel: 'Sales Order',
        reference: so.order_number || shortId(so.sales_order_id),
        summary: `${custName} · ${totalQty}${unitLabel} · ${formatINR(so.total_amount || 0)}`,
        customerName: custName,
        customerCode: cust?.customer_code || '',
        requestedBy: so.created_by_name || user?.name || 'Sales Team',
        requestedOn: so.order_date || so.createdAt,
        waiting: formatWaiting(so.createdAt || so.order_date, approvalStatus),
        approvalStatus,
        rawStatus: so.status,
        raw: so,
      };
    });
  }, [orders, customerMap, user]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const it of allItems) {
      if (it.approvalStatus === 'PENDING') pending++;
      else if (it.approvalStatus === 'APPROVED') approved++;
      else if (it.approvalStatus === 'REJECTED') rejected++;
    }
    return { PENDING: pending, APPROVED: approved, REJECTED: rejected };
  }, [allItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((it) => {
      if (it.approvalStatus !== tab) return false;
      if (typeFilter !== 'ALL' && it.type !== typeFilter) return false;
      if (!q) return true;
      return (
        it.approvalNo.toLowerCase().includes(q) ||
        it.reference.toLowerCase().includes(q) ||
        it.summary.toLowerCase().includes(q) ||
        it.customerName.toLowerCase().includes(q)
      );
    });
  }, [allItems, tab, typeFilter, search]);

  const handleApprove = async (item) => {
    setBusyId(item.id);
    let alertMsg = `This confirms the Sales Order for ${item.customerName} (${formatINR(item.raw.total_amount || 0)}) and updates its status to CONFIRMED.`;
    let hasShortage = false;

    try {
      // Cross-check BOTH Finished Goods stock and QC-passed Raw Material stock (via StockLedger)
      const [fgRes, rmRes] = await Promise.all([
        api.get('/finished-goods', {
          params: { branch_id: item.raw.branch_id || activeBranchId || undefined, limit: 200 },
          skipCache: true,
        }),
        api.get('/raw-materials', {
          params: { branch_id: item.raw.branch_id || activeBranchId || undefined, limit: 200 },
          skipCache: true,
        }),
      ]);
      const fgList = extractItems(fgRes);
      const rmList = extractItems(rmRes);
      const rmShortages = [];
      const rmChecks = [];
      let missingBom = false;

      for (const line of item.raw.items_embedded || []) {
        const fg = fgList.find((p) => p.product_id === line.product_id);
        const masterUnit = String(fg?.selling_unit || fg?.unit || 'PCS').toUpperCase();
        const lineUnit = String(line.unit || masterUnit).toUpperCase();
        const ppp = Number(line.pieces_per_pack || fg?.pieces_per_pack || 1) || 1;
        const orderedQty = Number(line.ordered_qty || 0);
        const orderedPcs = lineUnit === 'PCS' ? orderedQty : orderedQty * ppp;

        // Deduct any free Finished Goods already on hand to get true pieces needing production
        const fgAvailBase = Math.max(0, Number(fg?.current_stock || 0));
        const fgAvailPcs = masterUnit === 'PCS' ? fgAvailBase : fgAvailBase * ppp;
        const prodPcsNeeded = Math.max(0, orderedPcs - fgAvailPcs);

        if (prodPcsNeeded <= 0) continue;

        const bom = fg?.BOM_embedded || [];
        if (bom.length === 0) {
          missingBom = true;
          continue;
        }

        for (const b of bom) {
          const mat = rmList.find((m) => m.material_id === b.material_id);
          const bomUnit = String(b.unit || mat?.unit || 'KG').toUpperCase();
          const stockUnit = String(mat?.unit || bomUnit).toUpperCase();
          const availStock = Math.max(0, Number(mat?.current_stock || 0));
          const availInBomUnit = convertUnitQty(availStock, stockUnit, bomUnit);
          const effPerPc = effectiveConsumptionPerPiece(b.quantity_per_unit, b.wastage_percent);
          const reqQty = Number((prodPcsNeeded * effPerPc).toFixed(3));
          const availVal = availInBomUnit !== null ? Number(availInBomUnit.toFixed(3)) : 0;
          const shortage = Math.max(0, Number((reqQty - availVal).toFixed(3)));

          rmChecks.push({
            name: b.material_name || mat?.material_name || b.material_id,
            required: reqQty,
            available: availVal,
            shortage,
            unit: bomUnit,
          });
          if (shortage > 0.001) {
            rmShortages.push({
              name: b.material_name || mat?.material_name || b.material_id,
              required: reqQty,
              available: availVal,
              shortage,
              unit: bomUnit,
            });
          }
        }
      }

      if (rmShortages.length > 0) {
        hasShortage = true;
        const summary = rmShortages
          .map((s) => `• ${s.name}: Required ${s.required} ${s.unit} | Available (QC-Passed) ${s.available} ${s.unit} | Shortage ${s.shortage} ${s.unit}`)
          .join('\n');
        alertMsg = `Insufficient QC-Passed Raw Material Stock!\n\n${summary}\n\nDo you still want to approve this Sales Order?`;
      } else if (missingBom) {
        hasShortage = true;
        alertMsg = `No BOM is configured for this product to verify raw material stock. Approve ${item.reference} anyway?`;
      } else if (rmChecks.length > 0) {
        const okSummary = rmChecks
          .map((s) => `• ${s.name}: Required ${s.required} ${s.unit} | Available (QC-Passed) ${s.available} ${s.unit}`)
          .join('\n');
        alertMsg = `Sufficient QC-passed raw material stock is available.\n\n${okSummary}\n\nConfirm approval for ${item.reference}?`;
      } else {
        alertMsg = `Sufficient Finished Goods stock is available for ${item.customerName} (${formatINR(item.raw.total_amount || 0)}). Confirm approval?`;
      }
    } catch {
      // Proceed with standard confirmation if stock check endpoint briefly fails
    } finally {
      setBusyId('');
    }

    const ok = await askConfirm({
      title: hasShortage ? `Raw Material Shortage — Approve ${item.reference}?` : `Approve ${item.reference}?`,
      message: alertMsg,
      confirmLabel: hasShortage ? 'Approve Anyway' : 'Approve',
      danger: hasShortage,
    });
    if (!ok) return;
    setBusyId(item.id);
    try {
      await api.post(`/sales-orders/${item.id}/confirm`);
      toast(hasShortage ? `${item.reference} approved. Shortage sent to Production.` : `${item.reference} approved.`);
      setViewItem(null);
      await load();
    } catch (err) {
      toast(err.message || 'Failed to approve sales order.', 'error');
    } finally {
      setBusyId('');
    }
  };

  const handleReject = async (item) => {
    const ok = await askConfirm({
      title: `Reject ${item.reference}?`,
      message: `This will reject and cancel the Sales Order for ${item.customerName}. Its status will update to CANCELLED in Sales Orders.`,
      confirmLabel: 'Reject Order',
      danger: true,
    });
    if (!ok) return;
    setBusyId(item.id);
    try {
      await api.post(`/sales-orders/${item.id}/cancel`);
      toast(`${item.reference} rejected.`, 'info');
      setViewItem(null);
      await load();
    } catch (err) {
      toast(err.message || 'Failed to reject sales order.', 'error');
    } finally {
      setBusyId('');
    }
  };

  const tabs = [
    { id: 'PENDING', label: 'Pending' },
    { id: 'APPROVED', label: 'Approved' },
    { id: 'REJECTED', label: 'Rejected' },
  ];

  const canApprove = can('sales_orders:approve') || can('sales_orders:create');
  const canReject = can('sales_orders:cancel') || can('sales_orders:approve');

  return (
    <div className="space-y-4">
      <PageHeader
        title="Approvals"
        subtitle="Review, approve, or reject Sales Order requests. Decisions sync directly with Sales Orders."
        actions={
          <Button variant="secondary" size="sm" onClick={load}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        }
      />

      {/* Toolbar Card */}
      <div className="bg-white border border-[#DCE5E1] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[0_1px_2px_rgba(15,30,54,0.03)]">
        <div className="flex items-center gap-1.5 flex-wrap">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 h-[36px] px-4 rounded-lg text-[13.5px] font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#174236] text-white shadow-xs'
                    : 'text-[#334E73] hover:bg-[#F4F8F6]'
                }`}
              >
                <span>{t.label}</span>
                {counts[t.id] > 0 && (
                  <span
                    className={`inline-flex items-center justify-center min-w-[20px] h-[19px] px-1.5 rounded-full text-[11px] font-bold tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-[#EEF3F1] text-[#334E73]'
                    }`}
                  >
                    {counts[t.id]}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ref, no, title..."
              className="h-[36px] w-[220px] sm:w-[250px] pl-9 pr-3 text-[13px] bg-white border border-[#DCE5E1] rounded-lg text-[#0F1E36] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-[36px] px-3 text-[13px] font-semibold bg-white border border-[#DCE5E1] rounded-lg text-[#0F1E36] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 cursor-pointer"
          >
            <option value="SALES_ORDER">Sales Order</option>
          </select>
        </div>
      </div>

      {/* Table Card */}
      <div className="bg-white border border-[#DCE5E1] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,30,54,0.03)]">
        <div className="overflow-x-auto no-scrollbar">
          <table className="w-full text-[12.5px] border-collapse">
            <thead>
              <tr className="bg-[#F8FBFA] border-b border-[#DCE5E1] text-[10.5px] font-bold uppercase tracking-wider text-[#5A6E85]">
                <th className="py-2.5 px-3 text-left whitespace-nowrap">Approval #</th>
                <th className="py-2.5 px-2.5 text-left whitespace-nowrap">Reference</th>
                <th className="py-2.5 px-2.5 text-left">Summary</th>
                <th className="py-2.5 px-2.5 text-left whitespace-nowrap">Requested By</th>
                <th className="py-2.5 px-2.5 text-left whitespace-nowrap">Date</th>
                <th className="py-2.5 px-2 text-left whitespace-nowrap">Waiting</th>
                <th className="py-2.5 px-2 text-left whitespace-nowrap">Status</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-4">
                    <CenteredLoader label="Loading..." minHeight="min-h-[180px]" />
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-14 text-center">
                    <div className="flex flex-col items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-10 h-10 text-emerald-500 stroke-[1.75]" />
                      <p className="text-[14.5px] font-bold text-[#0F1E36] mt-1">No approval requests found</p>
                      <p className="text-[12.5px] text-slate-500">No records match the current filter.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((it) => (
                  <tr key={it.id} className="border-b border-[#EEF3F1] hover:bg-[#FAFCFB] transition-colors">
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#174236] whitespace-nowrap">{it.approvalNo}</td>
                    <td className="py-2.5 px-2.5 font-mono text-[12px] font-semibold text-[#0F1E36] whitespace-nowrap">{it.reference}</td>
                    <td className="py-2.5 px-2.5 text-slate-700 max-w-[200px] truncate" title={it.summary}>{it.summary}</td>
                    <td className="py-2.5 px-2.5 text-slate-600 whitespace-nowrap max-w-[120px] truncate" title={it.requestedBy}>{it.requestedBy}</td>
                    <td className="py-2.5 px-2.5 text-slate-600 whitespace-nowrap">{formatDate(it.requestedOn)}</td>
                    <td className="py-2.5 px-2 text-slate-600 tabular-nums whitespace-nowrap">{it.waiting}</td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <StatusText status={it.approvalStatus} />
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setViewItem(it)}
                          className="inline-flex items-center gap-1 h-[28px] px-2 text-[11.5px] font-semibold leading-none rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer whitespace-nowrap"
                        >
                          <Eye className="w-3 h-3 text-[#2F6F5E]" /> View
                        </button>
                        {it.approvalStatus === 'PENDING' && canApprove && (
                          <button
                            type="button"
                            disabled={busyId === it.id}
                            onClick={() => handleApprove(it)}
                            className="inline-flex items-center gap-1 h-[28px] px-2 text-[11.5px] font-semibold leading-none rounded-md bg-[#174236] hover:bg-[#1E5345] text-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            <Check className="w-3 h-3" /> Approve
                          </button>
                        )}
                        {it.approvalStatus === 'PENDING' && canReject && (
                          <button
                            type="button"
                            disabled={busyId === it.id}
                            onClick={() => handleReject(it)}
                            className="inline-flex items-center gap-1 h-[28px] px-2 text-[11.5px] font-semibold leading-none rounded-md bg-white text-red-600 hover:bg-red-50 border border-red-200 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            <X className="w-3 h-3" /> Reject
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

      {/* View Approval Detail Modal */}
      <Modal
        open={Boolean(viewItem)}
        onClose={() => setViewItem(null)}
        title={viewItem ? `${viewItem.approvalNo} — ${viewItem.reference}` : 'Approval Details'}
        width="max-w-2xl"
      >
        {viewItem && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4 text-[13px]">
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-400">Customer</p>
                <p className="font-bold text-[#0F1E36] mt-0.5">{viewItem.customerName}</p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-400">Approval Status</p>
                <div className="mt-1"><StatusText status={viewItem.approvalStatus} /></div>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-400">SO Status</p>
                <div className="mt-1"><StatusText status={viewItem.rawStatus} /></div>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-400">Order Date</p>
                <p className="font-semibold text-slate-700 mt-0.5">{formatDate(viewItem.raw.order_date)}</p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-400">Delivery Date</p>
                <p className="font-semibold text-slate-700 mt-0.5">{viewItem.raw.expected_delivery_date ? formatDate(viewItem.raw.expected_delivery_date) : '—'}</p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-400">Total Amount</p>
                <p className="font-extrabold text-[#17523F] mt-0.5 tabular-nums">{formatINR(viewItem.raw.total_amount || 0)}</p>
              </div>
            </div>

            <div className="border border-[#DCE5E1] rounded-lg overflow-hidden">
              <table className="w-full text-[12.5px] border-collapse">
                <thead>
                  <tr className="bg-[#EEF4F1] text-[#174236] text-[10.5px] uppercase tracking-wider">
                    <th className="py-2 px-3 text-left font-bold">Product</th>
                    <th className="py-2 px-3 text-right font-bold">Qty</th>
                    <th className="py-2 px-3 text-right font-bold">Rate</th>
                    <th className="py-2 px-3 text-center font-bold">GST %</th>
                    <th className="py-2 px-3 text-right font-bold">Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(viewItem.raw.items_embedded || []).map((line, i) => (
                    <tr key={`${line.product_id}-${i}`} className="border-t border-[#EDF2F0]">
                      <td className="py-2 px-3 font-semibold text-[#0F1E36]">{line.product_name || shortId(line.product_id)}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{line.ordered_qty} {line.unit || ''}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{formatINR(line.unit_price || 0)}</td>
                      <td className="py-2 px-3 text-center tabular-nums">{line.gst_rate ?? 0}%</td>
                      <td className="py-2 px-3 text-right font-bold tabular-nums text-[#0F1E36]">{formatINR(line.line_total || 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              {viewItem.approvalStatus === 'PENDING' && canApprove && (
                <Button size="sm" variant="primary" disabled={busyId === viewItem.id} onClick={() => handleApprove(viewItem)}>
                  <Check className="w-3.5 h-3.5" /> Approve Order
                </Button>
              )}
              {viewItem.approvalStatus === 'PENDING' && canReject && (
                <Button size="sm" variant="dangerOutline" disabled={busyId === viewItem.id} onClick={() => handleReject(viewItem)}>
                  <X className="w-3.5 h-3.5" /> Reject Order
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setViewItem(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
