/**
 * @file Reusable End-to-End Transaction Context & Traceability Panel.
 * Fetches live backend-resolved business context (Sales/Purchase Order, Customer/Supplier,
 * Product/Material, and connected process chain) and renders it inside View modals.
 */
import React, { useEffect, useState } from 'react';
import { ArrowRight, GitBranch, Loader2, Package, User } from 'lucide-react';
import { api } from '../../api/client.js';
import { formatDate } from '../../utils/calculations.js';
import { StatusText } from './Primitives.jsx';

export function TransactionContextPanel({ entityType, entityId, currentKey, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!entityType || !entityId) {
      setData(null);
      return;
    }
    let alive = true;
    setLoading(true);
    api
      .get(`/traceability/${entityType}/${encodeURIComponent(entityId)}`)
      .then((res) => {
        if (alive) setData(res?.data || null);
      })
      .catch(() => {
        if (alive) setData(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [entityType, entityId]);

  if (!entityType || !entityId) return null;

  if (loading) {
    return (
      <div className="rounded-xl bg-[#F4F8F6] border border-[#DCE5E1] px-4 py-3 flex items-center gap-2 text-[12px] font-semibold text-slate-500">
        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#174236]" />
        Loading order context...
      </div>
    );
  }

  if (!data) return null;

  const { orderContext, linkedRefs = [] } = data;
  const hasPartyOrOrder =
    orderContext &&
    (orderContext.order_number || orderContext.party_name || (orderContext.item_name && orderContext.item_name !== '—'));

  if (!hasPartyOrOrder && !orderContext?.note && linkedRefs.length === 0) return null;

  const isPurchase = orderContext?.kind === 'PURCHASE_ORDER';
  const orderHeading = isPurchase ? 'Purchase & Supplier Context' : 'Order & Customer Context';

  return (
    <div className="rounded-xl bg-[#F4F8F6] border border-[#CDE0D7] p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#174236]">
          <GitBranch className="w-3.5 h-3.5" />
          <span>{orderHeading}</span>
        </div>
        {orderContext?.order_status && <StatusText status={orderContext.order_status} />}
      </div>

      {orderContext?.note ? (
        <p className="text-[12px] font-medium text-slate-600 bg-white border border-[#DCE5E1] rounded-lg px-3 py-2">
          {orderContext.note}
        </p>
      ) : null}

      {hasPartyOrOrder && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12.5px]">
          {orderContext.order_number && (
            <div className="bg-white border border-[#DCE5E1] rounded-lg px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                {isPurchase ? 'PO Number' : 'Sales Order #'}
              </p>
              <p className="font-mono font-bold text-[#174236] mt-0.5">{orderContext.order_number}</p>
              {orderContext.order_date && (
                <p className="text-[11px] text-slate-500 mt-0.5">Date: {formatDate(orderContext.order_date)}</p>
              )}
            </div>
          )}

          {orderContext.party_name && (
            <div className="bg-white border border-[#DCE5E1] rounded-lg px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 flex items-center gap-1">
                <User className="w-3 h-3" /> {orderContext.party_label || 'Party'}
              </p>
              <p className="font-bold text-[#0F1E36] mt-0.5">{orderContext.party_name}</p>
              {orderContext.party_contact && (
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">{orderContext.party_contact}</p>
              )}
            </div>
          )}

          {orderContext.item_name && orderContext.item_name !== '—' && (
            <div className="bg-white border border-[#DCE5E1] rounded-lg px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 flex items-center gap-1">
                <Package className="w-3 h-3" /> {isPurchase ? 'Raw Material(s)' : 'Finished Good(s)'}
              </p>
              <p className="font-semibold text-[#0F1E36] mt-0.5">{orderContext.item_name}</p>
            </div>
          )}

          {(orderContext.ordered_qty > 0 || orderContext.delivery_date || orderContext.supplier_bill_number) && (
            <div className="bg-white border border-[#DCE5E1] rounded-lg px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                {orderContext.supplier_bill_number ? 'Supplier Bill / Qty' : 'Ordered Qty & Due'}
              </p>
              <p className="font-bold text-[#0F1E36] mt-0.5 tabular-nums">
                {orderContext.supplier_bill_number ? `${orderContext.supplier_bill_number} · ` : ''}
                {orderContext.ordered_qty > 0 ? `${orderContext.ordered_qty} ${orderContext.unit || ''}`.trim() : '—'}
              </p>
              {orderContext.delivery_date && (
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Due: {formatDate(orderContext.delivery_date)}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {linkedRefs.length > 0 && (
        <div className="pt-1">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-1.5">
            Related Transactions
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {linkedRefs.map((ref, idx) => {
              const isCurrent = currentKey && ref.key === currentKey;
              return (
                <React.Fragment key={`${ref.key}-${ref.id}`}>
                  {idx > 0 && <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />}
                  <button
                    type="button"
                    onClick={() => onNavigate && ref.targetPage && onNavigate(ref.targetPage)}
                    disabled={!onNavigate || !ref.targetPage}
                    title={`${ref.label}${ref.status ? ` (${ref.status})` : ''}`}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-mono font-bold border transition-colors ${
                      isCurrent
                        ? 'bg-[#174236] text-white border-[#174236]'
                        : 'bg-white text-[#174236] border-[#C6DDD3] hover:bg-[#EAF4EF] cursor-pointer'
                    }`}
                  >
                    <span className="font-sans text-[10px] font-semibold opacity-75">{ref.key}:</span>
                    {ref.number}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
