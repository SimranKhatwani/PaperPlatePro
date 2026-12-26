import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { buildSeedData, buildDefaultRoles, buildFullPermissions, STORAGE_KEY } from '../data/seedData.js';
import { genId, round2, todayISO, getNextDocNumber, calculateDocumentTotals, calculateDashboardKPIs } from '../utils/calculations.js';

const ErpContext = createContext(null);

function loadInitialData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.business && Array.isArray(parsed.finishedProducts)) {
        // Backfill roles cleanly for existing localStorage snapshots
        if (!Array.isArray(parsed.roles) || parsed.roles.length === 0) {
          parsed.roles = buildDefaultRoles();
        }
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not read PaperFlow data from localStorage, restoring seed data.', err);
  }
  return buildSeedData();
}

function nowTimestamp() {
  const now = new Date();
  const d = todayISO();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${d} ${hh}:${mm}`;
}

export function ErpProvider({ children }) {
  const [db, setDb] = useState(loadInitialData);
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  const [activeUser, setActiveUser] = useState('Rajesh Sharma');
  const [activeInvoiceId, setActiveInvoiceId] = useState(null);
  const [invoiceAutoPrint, setInvoiceAutoPrint] = useState(false);

  // Persist every change to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch (err) {
      console.error('Failed to persist ERP state to localStorage:', err);
    }
  }, [db]);

  const toast = useCallback((message, type = 'success') => {
    const id = genId('TST');
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const askConfirm = useCallback(({ title, message, confirmLabel = 'Confirm', danger = false }) => {
    return new Promise((resolve) => {
      setConfirmState({
        title,
        message,
        confirmLabel,
        danger,
        onConfirm: () => {
          setConfirmState(null);
          resolve(true);
        },
        onCancel: () => {
          setConfirmState(null);
          resolve(false);
        },
      });
    });
  }, []);

  const pushAudit = (prev, module, action, reference, details) => ({
    id: genId('AUD'),
    timestamp: nowTimestamp(),
    user: activeUser || prev.users?.[0]?.name || 'Admin',
    module,
    action,
    reference,
    details,
  });

  const openInvoicePreview = useCallback((invoiceId, autoPrint = false) => {
    setInvoiceAutoPrint(autoPrint);
    setActiveInvoiceId(invoiceId);
  }, []);

  const closeInvoicePreview = useCallback(() => {
    setInvoiceAutoPrint(false);
    setActiveInvoiceId(null);
  }, []);

  const resetDemoData = useCallback(() => {
    const fresh = buildSeedData();
    setDb(fresh);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // ignore storage quota errors
    }
    toast('Demo data has been reset to Shree Balaji Paper Products (FY 2026–27).', 'success');
  }, [toast]);

  // Generic CRUD helper for simple master/admin collections
  const saveRecord = useCallback((collection, record, moduleName, label) => {
    setDb((prev) => {
      const list = prev[collection] || [];
      const exists = list.some((r) => r.id === record.id);
      const nextItem = exists ? { ...list.find((r) => r.id === record.id), ...record } : { ...record, id: record.id || genId(collection.slice(0, 3)) };
      const nextList = exists ? list.map((r) => (r.id === nextItem.id ? nextItem : r)) : [nextItem, ...list];
      return {
        ...prev,
        [collection]: nextList,
        auditLogs: [
          pushAudit(prev, moduleName, exists ? `Updated ${label}` : `Created ${label}`, nextItem.number || nextItem.sku || nextItem.name || nextItem.id, `${exists ? 'Modified' : 'Added'} ${label}: ${nextItem.name || nextItem.id}`),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    toast(`${label} saved successfully.`, 'success');
  }, [toast, activeUser]);

  const deleteRecord = useCallback((collection, id, moduleName, label) => {
    setDb((prev) => {
      const target = (prev[collection] || []).find((r) => r.id === id);
      return {
        ...prev,
        [collection]: (prev[collection] || []).filter((r) => r.id !== id),
        auditLogs: [
          pushAudit(prev, moduleName, `Deleted ${label}`, target?.number || target?.sku || target?.name || id, `Removed ${label}`),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    toast(`${label} deleted.`, 'info');
  }, [toast, activeUser]);

  const updateSettings = useCallback((section, patch, label) => {
    setDb((prev) => ({
      ...prev,
      [section]: { ...(prev[section] || {}), ...patch },
      auditLogs: [
        pushAudit(prev, 'Administration', `Updated ${label}`, section, `Saved changes to ${label}`),
        ...(prev.auditLogs || []).slice(0, 199),
      ],
    }));
    toast(`${label} updated.`, 'success');
  }, [toast, activeUser]);

  // ---------- PURCHASES WORKFLOW ----------
  const createPurchase = useCallback((payload) => {
    let created = null;
    setDb((prev) => {
      const supplier = prev.suppliers.find((s) => s.id === payload.supplierId);
      const calc = calculateDocumentTotals(payload.items, supplier?.state || prev.business.state, prev.business.state, false);
      const number = payload.number || getNextDocNumber(prev.invoiceSettings.purchasePrefix, prev.purchases);
      const status = payload.status || 'Confirmed';
      const paidAmount = round2(Math.min(calc.grandTotal, Number(payload.paidAmount || 0)));

      created = {
        id: genId('PUR'),
        number,
        billRef: payload.billRef || number,
        date: payload.date || todayISO(),
        supplierId: payload.supplierId,
        supplierName: supplier?.name || '',
        supplierState: supplier?.state || prev.business.state,
        notes: payload.notes || '',
        ...calc,
        paidAmount,
        status,
        stockPosted: status === 'Confirmed',
      };

      let nextMaterials = prev.rawMaterials;
      let nextLedger = [...(prev.stockLedger || [])];

      if (status === 'Confirmed') {
        nextMaterials = prev.rawMaterials.map((rm) => {
          const line = calc.items.find((it) => it.itemId === rm.id);
          if (!line) return rm;
          const prevQty = Number(rm.stock || 0);
          const addQty = Number(line.qty || 0);
          const newQty = round2(prevQty + addQty);
          const newAvg =
            newQty > 0
              ? round2((prevQty * Number(rm.avgRate || 0) + addQty * Number(line.rate || 0)) / newQty)
              : Number(line.rate || rm.avgRate || 0);
          return { ...rm, stock: newQty, avgRate: newAvg };
        });

        calc.items.forEach((line) => {
          const rm = prev.rawMaterials.find((m) => m.id === line.itemId);
          nextLedger.unshift({
            id: genId('SL'),
            date: created.date,
            refType: 'Purchase',
            refNo: number,
            bucket: rm?.stockType || 'raw',
            itemId: line.itemId,
            itemName: line.itemName,
            inQty: Number(line.qty),
            outQty: 0,
            unit: line.unit,
            notes: `Confirmed purchase from ${created.supplierName}`,
          });
        });
      }

      const nextPayments = [...(prev.supplierPayments || [])];
      if (paidAmount > 0) {
        nextPayments.unshift({
          id: genId('PAY'),
          paymentNo: getNextDocNumber(prev.invoiceSettings.paymentPrefix, nextPayments, 'paymentNo'),
          date: created.date,
          supplierId: created.supplierId,
          supplierName: created.supplierName,
          purchaseId: created.id,
          purchaseNo: number,
          amount: paidAmount,
          mode: payload.paymentMode || 'NEFT',
          reference: payload.paymentRef || 'Initial Payment',
          notes: 'Paid with purchase entry',
        });
      }

      return {
        ...prev,
        rawMaterials: nextMaterials,
        purchases: [created, ...prev.purchases],
        supplierPayments: nextPayments,
        stockLedger: nextLedger,
        auditLogs: [
          pushAudit(prev, 'Purchases', 'Confirmed Purchase', number, `₹${created.grandTotal} from ${created.supplierName}`),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    toast(`Purchase ${created?.number || ''} saved and inventory updated.`, 'success');
    return created;
  }, [toast, activeUser]);

  const cancelPurchase = useCallback((purchaseId) => {
    let errorMsg = null;
    setDb((prev) => {
      const target = prev.purchases.find((p) => p.id === purchaseId);
      if (!target || target.status === 'Cancelled') return prev;
      // Check sufficient stock to reverse
      for (const line of target.items || []) {
        const rm = prev.rawMaterials.find((m) => m.id === line.itemId);
        if (rm && Number(rm.stock || 0) < Number(line.qty || 0)) {
          errorMsg = `Cannot cancel: only ${rm.stock} ${rm.unit} of ${rm.name} remaining (need ${line.qty} to reverse).`;
          return prev;
        }
      }
      const nextMaterials = prev.rawMaterials.map((rm) => {
        const line = (target.items || []).find((it) => it.itemId === rm.id);
        return line ? { ...rm, stock: round2(rm.stock - Number(line.qty || 0)) } : rm;
      });
      const reversalLedger = (target.items || []).map((line) => {
        const rm = prev.rawMaterials.find((m) => m.id === line.itemId);
        return {
          id: genId('SL'),
          date: todayISO(),
          refType: 'Purchase Reversal',
          refNo: target.number,
          bucket: rm?.stockType || 'raw',
          itemId: line.itemId,
          itemName: line.itemName,
          inQty: 0,
          outQty: Number(line.qty || 0),
          unit: line.unit,
          notes: `Cancelled purchase ${target.number}`,
        };
      });
      return {
        ...prev,
        rawMaterials: nextMaterials,
        purchases: prev.purchases.map((p) => (p.id === purchaseId ? { ...p, status: 'Cancelled' } : p)),
        stockLedger: [...reversalLedger, ...prev.stockLedger],
        auditLogs: [
          pushAudit(prev, 'Purchases', 'Cancelled Purchase', target.number, 'Reversed stock and supplier payable'),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    if (errorMsg) {
      toast(errorMsg, 'error');
      return false;
    }
    toast('Purchase cancelled and stock reversed.', 'info');
    return true;
  }, [toast, activeUser]);

  const createPurchaseReturn = useCallback((payload) => {
    let errorMsg = null;
    setDb((prev) => {
      const rm = prev.rawMaterials.find((m) => m.id === payload.itemId);
      const qty = Number(payload.qty || 0);
      if (!rm || qty <= 0) {
        errorMsg = 'Please select a valid material and quantity.';
        return prev;
      }
      if (Number(rm.stock || 0) < qty) {
        errorMsg = `Insufficient stock: available ${rm.stock} ${rm.unit}.`;
        return prev;
      }
      const sup = prev.suppliers.find((s) => s.id === payload.supplierId);
      const pur = prev.purchases.find((p) => p.id === payload.purchaseId);
      const rate = Number(payload.rate || rm.avgRate || 0);
      const gstRate = Number(payload.gstRate ?? rm.gstRate ?? 12);
      const taxable = round2(qty * rate);
      const tax = round2(taxable * (gstRate / 100));
      const total = round2(taxable + tax);
      const number = getNextDocNumber('PR/26-27/', prev.purchaseReturns);

      const ret = {
        id: genId('PR'),
        number,
        date: payload.date || todayISO(),
        purchaseId: payload.purchaseId || '',
        purchaseNo: pur?.number || 'Direct',
        supplierId: payload.supplierId,
        supplierName: sup?.name || '',
        itemId: rm.id,
        itemName: rm.name,
        qty,
        unit: rm.unit,
        rate,
        gstRate,
        taxable,
        tax,
        total,
        condition: payload.condition || 'Damaged',
        reason: payload.reason || '',
        status: 'Processed',
      };

      const nextMaterials = prev.rawMaterials.map((m) =>
        m.id === rm.id ? { ...m, stock: round2(m.stock - qty) } : m
      );

      const ledgerEntry = {
        id: genId('SL'),
        date: ret.date,
        refType: 'Purchase Return',
        refNo: number,
        bucket: rm.stockType || 'raw',
        itemId: rm.id,
        itemName: rm.name,
        inQty: 0,
        outQty: qty,
        unit: rm.unit,
        notes: `${ret.condition}: ${ret.reason || 'Returned to supplier'}`,
      };

      return {
        ...prev,
        rawMaterials: nextMaterials,
        purchaseReturns: [ret, ...prev.purchaseReturns],
        stockLedger: [ledgerEntry, ...prev.stockLedger],
        auditLogs: [
          pushAudit(prev, 'Purchases', 'Recorded Purchase Return', number, `${qty} ${rm.unit} ${rm.name}`),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    if (errorMsg) {
      toast(errorMsg, 'error');
      return false;
    }
    toast('Purchase return recorded and stock deducted.', 'success');
    return true;
  }, [toast, activeUser]);

  // ---------- STOCK ADJUSTMENT ----------
  const createStockAdjustment = useCallback((payload) => {
    let errorMsg = null;
    setDb((prev) => {
      const qty = Number(payload.qty || 0);
      if (qty <= 0) {
        errorMsg = 'Quantity must be greater than zero.';
        return prev;
      }
      const isRaw = payload.itemType === 'raw' || payload.itemType === 'packaging';
      let itemName = '';
      let unit = '';
      let bucket = payload.itemType;

      let nextMaterials = prev.rawMaterials;
      let nextProducts = prev.finishedProducts;

      if (isRaw) {
        const rm = prev.rawMaterials.find((m) => m.id === payload.itemId);
        if (!rm) {
          errorMsg = 'Select a valid material.';
          return prev;
        }
        if (payload.type === 'Decrease' && Number(rm.stock || 0) < qty) {
          errorMsg = `Cannot decrease below zero (available: ${rm.stock} ${rm.unit}).`;
          return prev;
        }
        itemName = rm.name;
        unit = rm.unit;
        bucket = rm.stockType;
        nextMaterials = prev.rawMaterials.map((m) =>
          m.id === rm.id
            ? { ...m, stock: round2(payload.type === 'Increase' ? m.stock + qty : m.stock - qty) }
            : m
        );
      } else {
        const fp = prev.finishedProducts.find((p) => p.id === payload.itemId);
        if (!fp) {
          errorMsg = 'Select a valid finished product.';
          return prev;
        }
        if (payload.type === 'Decrease' && Number(fp.packedStock || 0) < qty) {
          errorMsg = `Cannot decrease below zero (available: ${fp.packedStock} ${fp.packUnit}).`;
          return prev;
        }
        itemName = fp.name;
        unit = fp.packUnit;
        bucket = 'finished';
        nextProducts = prev.finishedProducts.map((p) =>
          p.id === fp.id
            ? { ...p, packedStock: round2(payload.type === 'Increase' ? p.packedStock + qty : p.packedStock - qty) }
            : p
        );
      }

      const number = getNextDocNumber('ADJ/26-27/', prev.stockAdjustments);
      const adj = {
        id: genId('ADJ'),
        number,
        date: payload.date || todayISO(),
        itemType: bucket,
        itemId: payload.itemId,
        itemName,
        unit,
        type: payload.type,
        qty,
        reason: payload.reason || '',
        adjustedBy: activeUser,
      };
      const ledgerEntry = {
        id: genId('SL'),
        date: adj.date,
        refType: 'Stock Adjustment',
        refNo: number,
        bucket,
        itemId: payload.itemId,
        itemName,
        inQty: payload.type === 'Increase' ? qty : 0,
        outQty: payload.type === 'Decrease' ? qty : 0,
        unit,
        notes: adj.reason || 'Manual stock adjustment',
      };
      return {
        ...prev,
        rawMaterials: nextMaterials,
        finishedProducts: nextProducts,
        stockAdjustments: [adj, ...prev.stockAdjustments],
        stockLedger: [ledgerEntry, ...prev.stockLedger],
        auditLogs: [
          pushAudit(prev, 'Inventory', 'Stock Adjustment', number, `${payload.type} ${qty} ${unit} of ${itemName}`),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    if (errorMsg) {
      toast(errorMsg, 'error');
      return false;
    }
    toast('Stock adjustment applied and ledger updated.', 'success');
    return true;
  }, [toast, activeUser]);

  // ---------- PRODUCTION & PACKING WORKFLOW ----------
  const createProductionBatch = useCallback((payload) => {
    let errorMsg = null;
    let createdNo = '';
    setDb((prev) => {
      const product = prev.finishedProducts.find((p) => p.id === payload.productId);
      const bom = prev.boms.find((b) => b.id === payload.bomId);
      const plannedQty = Number(payload.plannedQty || 0);
      if (!product || !bom || plannedQty <= 0) {
        errorMsg = 'Select a valid finished product, BOM, and planned quantity.';
        return prev;
      }

      const consumed = (payload.consumedMaterials || []).filter((m) => Number(m.qty) > 0);
      // Guard against negative raw material stock
      for (const line of consumed) {
        const rm = prev.rawMaterials.find((m) => m.id === line.materialId);
        if (!rm || Number(rm.stock || 0) < Number(line.qty || 0)) {
          errorMsg = `Insufficient raw material stock for ${rm?.name || line.materialName}. Available: ${rm?.stock || 0} ${rm?.unit || ''}.`;
          return prev;
        }
      }

      const batchNo = getNextDocNumber(prev.invoiceSettings.batchPrefix, prev.productionBatches, 'batchNo');
      createdNo = batchNo;
      const producedQty = Number(payload.producedQty || 0);
      const wastageQty = Number(payload.wastageQty || 0);
      const status = producedQty > 0 ? 'QC Pending' : 'In Progress';

      const batch = {
        id: genId('BCH'),
        batchNo,
        date: payload.date || todayISO(),
        planId: payload.planId || null,
        productId: product.id,
        productName: product.name,
        bomId: bom.id,
        machine: payload.machine || 'Line A — Hydraulic 1',
        plannedQty,
        producedQty,
        wastageQty,
        rejectedQty: 0,
        approvedQty: 0,
        packedQty: 0,
        consumedMaterials: consumed,
        qcStatus: 'Pending',
        qcInspector: '',
        qcDate: '',
        qcRemarks: '',
        status,
        materialsIssued: true,
      };

      const nextMaterials = prev.rawMaterials.map((rm) => {
        const line = consumed.find((c) => c.materialId === rm.id);
        return line ? { ...rm, stock: round2(rm.stock - Number(line.qty || 0)) } : rm;
      });

      const ledgerEntries = consumed.map((line) => {
        const rm = prev.rawMaterials.find((m) => m.id === line.materialId);
        return {
          id: genId('SL'),
          date: batch.date,
          refType: 'Production Issue',
          refNo: batchNo,
          bucket: rm?.stockType || 'raw',
          itemId: line.materialId,
          itemName: line.materialName,
          inQty: 0,
          outQty: Number(line.qty || 0),
          unit: line.unit,
          notes: `Issued for ${product.name}`,
        };
      });

      const nextPlans = payload.planId
        ? prev.productionPlans.map((pl) => (pl.id === payload.planId ? { ...pl, status: 'In Progress' } : pl))
        : prev.productionPlans;

      return {
        ...prev,
        rawMaterials: nextMaterials,
        productionBatches: [batch, ...prev.productionBatches],
        productionPlans: nextPlans,
        stockLedger: [...ledgerEntries, ...prev.stockLedger],
        auditLogs: [
          pushAudit(prev, 'Production', 'Created Batch', batchNo, `Issued materials for ${plannedQty} pcs ${product.name}`),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    if (errorMsg) {
      toast(errorMsg, 'error');
      return false;
    }
    toast(`Batch ${createdNo} created and raw materials deducted.`, 'success');
    return true;
  }, [toast, activeUser]);

  const recordBatchOutput = useCallback((batchId, { producedQty, wastageQty, extraMaterials = [] }) => {
    let errorMsg = null;
    setDb((prev) => {
      const batch = prev.productionBatches.find((b) => b.id === batchId);
      if (!batch) return prev;
      if (batch.qcStatus === 'Approved') {
        errorMsg = 'Cannot modify output after QC approval.';
        return prev;
      }

      const filteredExtras = (extraMaterials || []).filter((m) => Number(m.qty) > 0);
      for (const line of filteredExtras) {
        const rm = prev.rawMaterials.find((m) => m.id === line.materialId);
        if (!rm || Number(rm.stock || 0) < Number(line.qty || 0)) {
          errorMsg = `Insufficient extra stock for ${rm?.name || line.materialName}.`;
          return prev;
        }
      }

      const nextMaterials = prev.rawMaterials.map((rm) => {
        const line = filteredExtras.find((e) => e.materialId === rm.id);
        return line ? { ...rm, stock: round2(rm.stock - Number(line.qty || 0)) } : rm;
      });

      const mergedConsumed = [...(batch.consumedMaterials || [])];
      filteredExtras.forEach((ex) => {
        const existing = mergedConsumed.find((c) => c.materialId === ex.materialId);
        if (existing) existing.qty = round2(existing.qty + Number(ex.qty));
        else mergedConsumed.push(ex);
      });

      const extraLedger = filteredExtras.map((line) => ({
        id: genId('SL'),
        date: todayISO(),
        refType: 'Production Issue',
        refNo: batch.batchNo,
        bucket: 'raw',
        itemId: line.materialId,
        itemName: line.materialName,
        inQty: 0,
        outQty: Number(line.qty),
        unit: line.unit,
        notes: `Additional consumption in ${batch.batchNo}`,
      }));

      return {
        ...prev,
        rawMaterials: nextMaterials,
        productionBatches: prev.productionBatches.map((b) =>
          b.id === batchId
            ? {
                ...b,
                producedQty: Number(producedQty || 0),
                wastageQty: Number(wastageQty || 0),
                consumedMaterials: mergedConsumed,
                status: 'QC Pending',
              }
            : b
        ),
        stockLedger: [...extraLedger, ...prev.stockLedger],
        auditLogs: [
          pushAudit(prev, 'Production', 'Updated Batch Output', batch.batchNo, `Produced ${producedQty} pcs, wastage ${wastageQty} pcs`),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    if (errorMsg) {
      toast(errorMsg, 'error');
      return false;
    }
    toast('Production output recorded and sent to Quality Control.', 'success');
    return true;
  }, [toast, activeUser]);

  const approveBatchQC = useCallback((batchId, { rejectedQty, qcInspector, qcRemarks }) => {
    let errorMsg = null;
    setDb((prev) => {
      const batch = prev.productionBatches.find((b) => b.id === batchId);
      if (!batch) return prev;
      if (batch.qcStatus === 'Approved') {
        errorMsg = 'This batch has already been QC approved (duplicate prevention).';
        return prev;
      }
      const produced = Number(batch.producedQty || 0);
      const rejected = Number(rejectedQty || 0);
      if (produced <= 0) {
        errorMsg = 'Record produced quantity before QC approval.';
        return prev;
      }
      if (rejected > produced) {
        errorMsg = 'Rejected quantity cannot exceed produced quantity.';
        return prev;
      }
      const approved = produced - rejected;

      const nextProducts = prev.finishedProducts.map((p) =>
        p.id === batch.productId ? { ...p, looseStock: Number(p.looseStock || 0) + approved } : p
      );

      const ledgerEntry = {
        id: genId('SL'),
        date: todayISO(),
        refType: 'QC Approval (WIP→Loose)',
        refNo: batch.batchNo,
        bucket: 'wip',
        itemId: batch.productId,
        itemName: batch.productName,
        inQty: approved,
        outQty: 0,
        unit: 'Pcs',
        notes: `QC approved by ${qcInspector || activeUser}; rejected ${rejected} pcs`,
      };

      const nextPlans = batch.planId
        ? prev.productionPlans.map((pl) => (pl.id === batch.planId ? { ...pl, status: 'Completed' } : pl))
        : prev.productionPlans;

      return {
        ...prev,
        finishedProducts: nextProducts,
        productionPlans: nextPlans,
        productionBatches: prev.productionBatches.map((b) =>
          b.id === batchId
            ? {
                ...b,
                rejectedQty: rejected,
                approvedQty: approved,
                qcStatus: 'Approved',
                qcInspector: qcInspector || activeUser,
                qcDate: todayISO(),
                qcRemarks: qcRemarks || 'Approved',
                status: 'QC Approved',
              }
            : b
        ),
        stockLedger: [ledgerEntry, ...prev.stockLedger],
        auditLogs: [
          pushAudit(prev, 'Quality Control', 'Approved Batch QC', batch.batchNo, `Approved ${approved} pcs (${rejected} rejected)`),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    if (errorMsg) {
      toast(errorMsg, 'error');
      return false;
    }
    toast('Quality inspection approved. Loose finished stock updated.', 'success');
    return true;
  }, [toast, activeUser]);

  const recordPacking = useCallback((payload) => {
    let errorMsg = null;
    setDb((prev) => {
      const product = prev.finishedProducts.find((p) => p.id === payload.productId);
      const batch = prev.productionBatches.find((b) => b.id === payload.batchId);
      if (!product) {
        errorMsg = 'Select a valid product.';
        return prev;
      }
      const pcsPerPacket = Number(payload.pcsPerPacket || product.pcsPerPacket || 100);
      const packets = Number(payload.packetsProduced || 0);
      const pcsNeeded = packets * pcsPerPacket;
      const bagsUsed = Number(payload.bagsUsed ?? packets);
      const cartonsUsed = Number(payload.cartonsUsed || 0);
      const labelsUsed = Number(payload.labelsUsed ?? packets);

      if (packets <= 0 || pcsPerPacket <= 0) {
        errorMsg = 'Packets produced and pcs per packet must be greater than zero.';
        return prev;
      }
      if (Number(product.looseStock || 0) < pcsNeeded) {
        errorMsg = `Insufficient unpacked loose stock: need ${pcsNeeded} pcs, available ${product.looseStock} pcs.`;
        return prev;
      }

      const bagMat = payload.bagMaterialId ? prev.rawMaterials.find((m) => m.id === payload.bagMaterialId) : null;
      const cartonMat = payload.cartonMaterialId ? prev.rawMaterials.find((m) => m.id === payload.cartonMaterialId) : null;
      const labelMat = prev.rawMaterials.find((m) => m.id === 'RM-09');

      if (bagMat && bagsUsed > Number(bagMat.stock || 0)) {
        errorMsg = `Insufficient poly bag stock (${bagMat.name}): available ${bagMat.stock}.`;
        return prev;
      }
      if (cartonMat && cartonsUsed > Number(cartonMat.stock || 0)) {
        errorMsg = `Insufficient carton stock (${cartonMat.name}): available ${cartonMat.stock}.`;
        return prev;
      }
      if (labelMat && labelsUsed > Number(labelMat.stock || 0)) {
        errorMsg = `Insufficient label stock (${labelMat.name}): available ${labelMat.stock}.`;
        return prev;
      }

      const packNo = getNextDocNumber('PK/26-27/', prev.packingRecords, 'packNo');
      const rec = {
        id: genId('PCK'),
        packNo,
        date: payload.date || todayISO(),
        batchId: batch?.id || '',
        batchNo: batch?.batchNo || 'General Loose',
        productId: product.id,
        productName: product.name,
        pcsPacked: pcsNeeded,
        pcsPerPacket,
        packetsProduced: packets,
        bagMaterialId: bagMat?.id || '',
        bagsUsed: bagMat ? bagsUsed : 0,
        cartonMaterialId: cartonMat?.id || '',
        cartonsUsed: cartonMat ? cartonsUsed : 0,
        labelsUsed: labelMat ? labelsUsed : 0,
        notes: payload.notes || '',
      };

      const nextMaterials = prev.rawMaterials.map((m) => {
        if (bagMat && m.id === bagMat.id) return { ...m, stock: round2(m.stock - bagsUsed) };
        if (cartonMat && m.id === cartonMat.id) return { ...m, stock: round2(m.stock - cartonsUsed) };
        if (labelMat && m.id === labelMat.id) return { ...m, stock: round2(m.stock - labelsUsed) };
        return m;
      });

      const nextProducts = prev.finishedProducts.map((p) =>
        p.id === product.id
          ? {
              ...p,
              looseStock: Math.max(0, Number(p.looseStock || 0) - pcsNeeded),
              packedStock: round2(Number(p.packedStock || 0) + packets),
            }
          : p
      );

      const nextBatches = batch
        ? prev.productionBatches.map((b) => {
            if (b.id !== batch.id) return b;
            const totalPacked = Number(b.packedQty || 0) + pcsNeeded;
            return {
              ...b,
              packedQty: totalPacked,
              status: totalPacked >= Number(b.approvedQty || 0) ? 'Packed' : b.status,
            };
          })
        : prev.productionBatches;

      const ledgerEntries = [
        {
          id: genId('SL'),
          date: rec.date,
          refType: 'Packing',
          refNo: packNo,
          bucket: 'finished',
          itemId: product.id,
          itemName: product.name,
          inQty: packets,
          outQty: 0,
          unit: product.packUnit || 'Pkt',
          notes: `Packed ${pcsNeeded} pcs (${pcsPerPacket} pcs/pkt) from ${rec.batchNo}`,
        },
      ];
      if (bagMat && bagsUsed > 0) {
        ledgerEntries.push({
          id: genId('SL'),
          date: rec.date,
          refType: 'Packing',
          refNo: packNo,
          bucket: 'packaging',
          itemId: bagMat.id,
          itemName: bagMat.name,
          inQty: 0,
          outQty: bagsUsed,
          unit: bagMat.unit,
          notes: `Used for ${packNo}`,
        });
      }
      if (cartonMat && cartonsUsed > 0) {
        ledgerEntries.push({
          id: genId('SL'),
          date: rec.date,
          refType: 'Packing',
          refNo: packNo,
          bucket: 'packaging',
          itemId: cartonMat.id,
          itemName: cartonMat.name,
          inQty: 0,
          outQty: cartonsUsed,
          unit: cartonMat.unit,
          notes: `Used for ${packNo}`,
        });
      }
      if (labelMat && labelsUsed > 0) {
        ledgerEntries.push({
          id: genId('SL'),
          date: rec.date,
          refType: 'Packing',
          refNo: packNo,
          bucket: 'packaging',
          itemId: labelMat.id,
          itemName: labelMat.name,
          inQty: 0,
          outQty: labelsUsed,
          unit: labelMat.unit,
          notes: `Used for ${packNo}`,
        });
      }

      return {
        ...prev,
        rawMaterials: nextMaterials,
        finishedProducts: nextProducts,
        productionBatches: nextBatches,
        packingRecords: [rec, ...prev.packingRecords],
        stockLedger: [...ledgerEntries, ...prev.stockLedger],
        auditLogs: [
          pushAudit(prev, 'Packing', 'Completed Packing', packNo, `${packets} pkts (${pcsNeeded} pcs) of ${product.name}`),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    if (errorMsg) {
      toast(errorMsg, 'error');
      return false;
    }
    toast('Packing saved! Packaging stock deducted and finished goods increased.', 'success');
    return true;
  }, [toast, activeUser]);

  // ---------- SALES ORDERS & GST INVOICES ----------
  const createSalesOrder = useCallback((payload) => {
    let created = null;
    setDb((prev) => {
      const cust = prev.customers.find((c) => c.id === payload.customerId);
      const calc = calculateDocumentTotals(payload.items, cust?.state || prev.business.state, prev.business.state, Boolean(payload.taxInclusive));
      const number = payload.number || getNextDocNumber(prev.invoiceSettings.orderPrefix, prev.salesOrders);
      created = {
        id: genId('SO'),
        number,
        date: payload.date || todayISO(),
        deliveryDate: payload.deliveryDate || payload.date || todayISO(),
        customerId: payload.customerId,
        customerName: cust?.name || '',
        customerState: cust?.state || prev.business.state,
        notes: payload.notes || '',
        taxInclusive: Boolean(payload.taxInclusive),
        ...calc,
        status: payload.status || 'Confirmed',
      };
      return {
        ...prev,
        salesOrders: [created, ...prev.salesOrders],
        auditLogs: [
          pushAudit(prev, 'Sales & Billing', 'Created Sales Order', number, `₹${created.grandTotal} for ${created.customerName}`),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    toast(`Sales order ${created?.number || ''} created.`, 'success');
    return created;
  }, [toast, activeUser]);

  const createSalesInvoice = useCallback((payload) => {
    let errorMsg = null;
    let created = null;
    setDb((prev) => {
      const cust = prev.customers.find((c) => c.id === payload.customerId);
      if (!cust) {
        errorMsg = 'Please select a customer.';
        return prev;
      }
      const validItems = (payload.items || []).filter((it) => it.productId && Number(it.qty) > 0);
      if (validItems.length === 0) {
        errorMsg = 'Add at least one line item with quantity > 0.';
        return prev;
      }
      // Prevent negative finished goods stock
      const qtyByProduct = {};
      validItems.forEach((it) => {
        qtyByProduct[it.productId] = (qtyByProduct[it.productId] || 0) + Number(it.qty || 0);
      });
      for (const [pid, need] of Object.entries(qtyByProduct)) {
        const fp = prev.finishedProducts.find((p) => p.id === pid);
        if (!fp || Number(fp.packedStock || 0) < need) {
          errorMsg = `Insufficient finished stock for ${fp?.name || pid}. Available: ${fp?.packedStock || 0} ${fp?.packUnit || 'Pkt'}, need ${need}.`;
          return prev;
        }
      }

      const calc = calculateDocumentTotals(
        validItems,
        cust.state || prev.business.state,
        prev.business.state,
        Boolean(payload.taxInclusive)
      );
      const number = payload.number || getNextDocNumber(prev.invoiceSettings.invoicePrefix, prev.salesInvoices);
      const paidAmount = round2(Math.min(calc.grandTotal, Number(payload.paidAmount || 0)));
      const status = paidAmount >= calc.grandTotal ? 'Paid' : paidAmount > 0 ? 'Partially Paid' : 'Unpaid';

      created = {
        id: genId('INV'),
        number,
        date: payload.date || todayISO(),
        dueDate: payload.dueDate || payload.date || todayISO(),
        orderRef: payload.orderRef || '',
        sourceOrderId: payload.sourceOrderId || null,
        customerId: cust.id,
        customerName: cust.name,
        customerGstin: cust.gstin || 'Unregistered',
        customerState: cust.state,
        customerPhone: cust.phone,
        billingAddress: payload.billingAddress || cust.billingAddress,
        shippingAddress: payload.shippingAddress || cust.shippingAddress || cust.billingAddress,
        taxInclusive: Boolean(payload.taxInclusive),
        reverseCharge: Boolean(payload.reverseCharge),
        notes: payload.notes || '',
        ...calc,
        paidAmount,
        status,
      };

      const nextProducts = prev.finishedProducts.map((fp) => {
        const deduct = qtyByProduct[fp.id];
        return deduct ? { ...fp, packedStock: round2(fp.packedStock - deduct) } : fp;
      });

      const ledgerEntries = calc.items.map((it) => ({
        id: genId('SL'),
        date: created.date,
        refType: 'Sales Invoice',
        refNo: number,
        bucket: 'finished',
        itemId: it.productId,
        itemName: it.productName,
        inQty: 0,
        outQty: Number(it.qty),
        unit: it.unit || 'Pkt',
        notes: `Sold to ${cust.name}`,
      }));

      const nextReceipts = [...(prev.customerReceipts || [])];
      if (paidAmount > 0) {
        nextReceipts.unshift({
          id: genId('RCP'),
          receiptNo: getNextDocNumber(prev.invoiceSettings.receiptPrefix, nextReceipts, 'receiptNo'),
          date: created.date,
          customerId: cust.id,
          customerName: cust.name,
          invoiceId: created.id,
          invoiceNo: number,
          amount: paidAmount,
          mode: payload.paymentMode || 'UPI',
          reference: payload.paymentRef || 'Against Invoice',
          notes: 'Received at invoicing',
        });
      }

      const nextOrders = payload.sourceOrderId
        ? prev.salesOrders.map((o) => (o.id === payload.sourceOrderId ? { ...o, status: 'Invoiced' } : o))
        : prev.salesOrders;

      return {
        ...prev,
        finishedProducts: nextProducts,
        salesInvoices: [created, ...prev.salesInvoices],
        salesOrders: nextOrders,
        customerReceipts: nextReceipts,
        stockLedger: [...ledgerEntries, ...prev.stockLedger],
        auditLogs: [
          pushAudit(prev, 'Sales & Billing', 'Finalized Invoice', number, `₹${created.grandTotal} to ${cust.name} (${calc.isInterState ? 'IGST' : 'CGST+SGST'})`),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    if (errorMsg) {
      toast(errorMsg, 'error');
      return null;
    }
    toast(`GST Invoice ${created?.number || ''} finalized and stock deducted.`, 'success');
    return created;
  }, [toast, activeUser]);

  const cancelSalesInvoice = useCallback((invoiceId) => {
    let targetNo = '';
    setDb((prev) => {
      const inv = prev.salesInvoices.find((i) => i.id === invoiceId);
      if (!inv || inv.status === 'Cancelled') return prev;
      targetNo = inv.number;

      const addBack = {};
      (inv.items || []).forEach((it) => {
        addBack[it.productId] = (addBack[it.productId] || 0) + Number(it.qty || 0);
      });

      const nextProducts = prev.finishedProducts.map((fp) => {
        const qty = addBack[fp.id];
        return qty ? { ...fp, packedStock: round2(Number(fp.packedStock || 0) + qty) } : fp;
      });

      const ledgerEntries = (inv.items || []).map((it) => ({
        id: genId('SL'),
        date: todayISO(),
        refType: 'Invoice Cancellation',
        refNo: inv.number,
        bucket: 'finished',
        itemId: it.productId,
        itemName: it.productName,
        inQty: Number(it.qty || 0),
        outQty: 0,
        unit: it.unit || 'Pkt',
        notes: `Restored stock from cancelled invoice ${inv.number}`,
      }));

      return {
        ...prev,
        finishedProducts: nextProducts,
        salesInvoices: prev.salesInvoices.map((i) =>
          i.id === invoiceId ? { ...i, status: 'Cancelled', cancelledDate: todayISO() } : i
        ),
        stockLedger: [...ledgerEntries, ...prev.stockLedger],
        auditLogs: [
          pushAudit(prev, 'Sales & Billing', 'Cancelled Invoice', inv.number, 'Reversed finished goods stock and customer receivable'),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    if (targetNo) {
      toast(`Invoice ${targetNo} cancelled. Stock and receivable reversed.`, 'info');
    }
  }, [toast, activeUser]);

  const createSalesReturn = useCallback((payload) => {
    let errorMsg = null;
    setDb((prev) => {
      const inv = prev.salesInvoices.find((i) => i.id === payload.invoiceId);
      const fp = prev.finishedProducts.find((p) => p.id === payload.productId);
      const qty = Number(payload.qty || 0);
      if (!fp || qty <= 0) {
        errorMsg = 'Select a valid product and quantity.';
        return prev;
      }
      const cust = prev.customers.find((c) => c.id === (inv?.customerId || payload.customerId));
      const rate = Number(payload.rate || fp.sellingPrice || 0);
      const gstRate = Number(payload.gstRate ?? fp.gstRate ?? 12);
      const taxable = round2(qty * rate);
      const tax = round2(taxable * (gstRate / 100));
      const total = round2(taxable + tax);
      const number = getNextDocNumber('SR/26-27/', prev.salesReturns);

      const ret = {
        id: genId('SR'),
        number,
        date: payload.date || todayISO(),
        invoiceId: inv?.id || '',
        invoiceNo: inv?.number || 'Direct',
        customerId: cust?.id || '',
        customerName: cust?.name || '',
        productId: fp.id,
        productName: fp.name,
        qty,
        unit: fp.packUnit,
        rate,
        gstRate,
        taxable,
        tax,
        total,
        condition: payload.condition || 'Good',
        reason: payload.reason || '',
        status: 'Processed',
      };

      const nextProducts =
        ret.condition === 'Good'
          ? prev.finishedProducts.map((p) =>
              p.id === fp.id ? { ...p, packedStock: round2(Number(p.packedStock || 0) + qty) } : p
            )
          : prev.finishedProducts;

      const cnNo = getNextDocNumber('CN/26-27/', prev.creditNotes);
      const creditNote = {
        id: genId('CN'),
        number: cnNo,
        date: ret.date,
        invoiceId: ret.invoiceId,
        invoiceNo: ret.invoiceNo,
        customerId: ret.customerId,
        customerName: ret.customerName,
        salesReturnNo: number,
        amount: total,
        reason: `Credit against ${number} (${ret.condition}): ${ret.reason || 'Sales return'}`,
        status: 'Issued',
      };

      const ledgerEntries =
        ret.condition === 'Good'
          ? [
              {
                id: genId('SL'),
                date: ret.date,
                refType: 'Sales Return',
                refNo: number,
                bucket: 'finished',
                itemId: fp.id,
                itemName: fp.name,
                inQty: qty,
                outQty: 0,
                unit: fp.packUnit,
                notes: 'Good condition return restocked',
              },
            ]
          : [];

      return {
        ...prev,
        finishedProducts: nextProducts,
        salesReturns: [ret, ...prev.salesReturns],
        creditNotes: [creditNote, ...prev.creditNotes],
        stockLedger: [...ledgerEntries, ...prev.stockLedger],
        auditLogs: [
          pushAudit(prev, 'Sales & Billing', 'Sales Return & Credit Note', number, `${qty} ${fp.packUnit} (${ret.condition}) · CN ${cnNo}`),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    if (errorMsg) {
      toast(errorMsg, 'error');
      return false;
    }
    toast('Sales return processed and credit note issued automatically.', 'success');
    return true;
  }, [toast, activeUser]);

  // ---------- PAYMENTS & EXPENSES ----------
  const recordCustomerReceipt = useCallback((payload) => {
    let errorMsg = null;
    setDb((prev) => {
      const amt = round2(Number(payload.amount || 0));
      if (amt <= 0) {
        errorMsg = 'Receipt amount must be greater than zero.';
        return prev;
      }
      const cust = prev.customers.find((c) => c.id === payload.customerId);
      const inv = payload.invoiceId ? prev.salesInvoices.find((i) => i.id === payload.invoiceId) : null;
      const receiptNo = getNextDocNumber(prev.invoiceSettings.receiptPrefix, prev.customerReceipts, 'receiptNo');

      const rec = {
        id: genId('RCP'),
        receiptNo,
        date: payload.date || todayISO(),
        customerId: payload.customerId,
        customerName: cust?.name || '',
        invoiceId: inv?.id || '',
        invoiceNo: inv?.number || 'Advance / On Account',
        amount: amt,
        mode: payload.mode || 'UPI',
        reference: payload.reference || '',
        notes: payload.notes || '',
      };

      const nextInvoices = inv
        ? prev.salesInvoices.map((i) => {
            if (i.id !== inv.id) return i;
            const nextPaid = round2(Number(i.paidAmount || 0) + amt);
            const nextStatus =
              i.status === 'Cancelled'
                ? 'Cancelled'
                : nextPaid >= Number(i.grandTotal || 0)
                  ? 'Paid'
                  : 'Partially Paid';
            return { ...i, paidAmount: nextPaid, status: nextStatus };
          })
        : prev.salesInvoices;

      return {
        ...prev,
        salesInvoices: nextInvoices,
        customerReceipts: [rec, ...prev.customerReceipts],
        auditLogs: [
          pushAudit(prev, 'Payments', 'Recorded Receipt', receiptNo, `₹${amt} from ${rec.customerName} (${rec.invoiceNo})`),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    if (errorMsg) {
      toast(errorMsg, 'error');
      return false;
    }
    toast('Customer payment receipt recorded and invoice balance updated.', 'success');
    return true;
  }, [toast, activeUser]);

  const recordSupplierPayment = useCallback((payload) => {
    let errorMsg = null;
    setDb((prev) => {
      const amt = round2(Number(payload.amount || 0));
      if (amt <= 0) {
        errorMsg = 'Payment amount must be greater than zero.';
        return prev;
      }
      const sup = prev.suppliers.find((s) => s.id === payload.supplierId);
      const pur = payload.purchaseId ? prev.purchases.find((p) => p.id === payload.purchaseId) : null;
      const paymentNo = getNextDocNumber(prev.invoiceSettings.paymentPrefix, prev.supplierPayments, 'paymentNo');

      const rec = {
        id: genId('PAY'),
        paymentNo,
        date: payload.date || todayISO(),
        supplierId: payload.supplierId,
        supplierName: sup?.name || '',
        purchaseId: pur?.id || '',
        purchaseNo: pur?.number || 'Advance / On Account',
        amount: amt,
        mode: payload.mode || 'NEFT',
        reference: payload.reference || '',
        notes: payload.notes || '',
      };

      const nextPurchases = pur
        ? prev.purchases.map((p) =>
            p.id === pur.id ? { ...p, paidAmount: round2(Number(p.paidAmount || 0) + amt) } : p
          )
        : prev.purchases;

      return {
        ...prev,
        purchases: nextPurchases,
        supplierPayments: [rec, ...prev.supplierPayments],
        auditLogs: [
          pushAudit(prev, 'Payments', 'Supplier Payment', paymentNo, `₹${amt} to ${rec.supplierName} (${rec.purchaseNo})`),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    if (errorMsg) {
      toast(errorMsg, 'error');
      return false;
    }
    toast('Supplier payment recorded and payable updated.', 'success');
    return true;
  }, [toast, activeUser]);

  const changeMaterialBucket = useCallback((materialId, nextBucket, reason = '') => {
    let errorMsg = null;
    let movedItemName = '';
    setDb((prev) => {
      const mat = prev.rawMaterials.find((m) => m.id === materialId);
      if (!mat) {
        errorMsg = 'Material not found.';
        return prev;
      }
      if (!['raw', 'packaging'].includes(nextBucket)) {
        errorMsg = 'Select a valid destination bucket (Raw Material or Packaging).';
        return prev;
      }
      if (mat.stockType === nextBucket) {
        errorMsg = `${mat.name} is already in that bucket.`;
        return prev;
      }

      movedItemName = mat.name;
      const prevBucket = mat.stockType;
      const refNo = `TRF-${Date.now().toString(36).slice(-5).toUpperCase()}`;
      const qty = Number(mat.stock || 0);
      const date = todayISO();
      const noteText = reason?.trim() || `Reclassified from ${prevBucket} to ${nextBucket}`;

      const ledgerEntries = qty > 0
        ? [
            {
              id: genId('SL'),
              date,
              refType: 'Bucket Transfer',
              refNo,
              bucket: nextBucket,
              itemId: mat.id,
              itemName: mat.name,
              inQty: qty,
              outQty: 0,
              unit: mat.unit,
              notes: noteText,
            },
            {
              id: genId('SL'),
              date,
              refType: 'Bucket Transfer',
              refNo,
              bucket: prevBucket,
              itemId: mat.id,
              itemName: mat.name,
              inQty: 0,
              outQty: qty,
              unit: mat.unit,
              notes: noteText,
            },
          ]
        : [];

      return {
        ...prev,
        rawMaterials: prev.rawMaterials.map((m) =>
          m.id === materialId ? { ...m, stockType: nextBucket } : m
        ),
        stockLedger: [...ledgerEntries, ...prev.stockLedger],
        auditLogs: [
          pushAudit(
            prev,
            'Inventory',
            'Changed Stock Bucket',
            refNo,
            `Moved ${mat.name} from ${prevBucket === 'raw' ? 'Raw Material' : 'Packaging'} to ${nextBucket === 'raw' ? 'Raw Material' : 'Packaging'}`
          ),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });
    if (errorMsg) {
      toast(errorMsg, 'error');
      return false;
    }
    toast(
      `Moved "${movedItemName}" to ${nextBucket === 'raw' ? 'Raw Materials' : 'Packaging Stock'}.`,
      'success'
    );
    return true;
  }, [toast, activeUser]);

  // ---------- ROLES & PERMISSIONS ----------
  const saveRole = useCallback((roleInput) => {
    const trimmedName = String(roleInput?.name || '').trim();
    if (!trimmedName) {
      toast('Role name is required.', 'error');
      return null;
    }

    const currentRoles = Array.isArray(db.roles) && db.roles.length > 0 ? db.roles : buildDefaultRoles();
    const existing = roleInput.id ? currentRoles.find((r) => r.id === roleInput.id) : null;

    const duplicate = currentRoles.some(
      (r) => r.name.toLowerCase() === trimmedName.toLowerCase() && r.id !== existing?.id
    );
    if (duplicate) {
      toast(`A role named "${trimmedName}" already exists.`, 'error');
      return null;
    }

    const isSystem = Boolean(existing?.isSystem || existing?.name === 'Admin');
    const nextName = isSystem ? existing.name : trimmedName;
    const nextPermissions = isSystem
      ? buildFullPermissions()
      : roleInput.permissions || existing?.permissions || {};

    const savedRole = existing
      ? {
          ...existing,
          name: nextName,
          description: String(roleInput.description ?? existing.description ?? '').trim(),
          permissions: nextPermissions,
        }
      : {
          id: genId('ROL'),
          name: nextName,
          description: String(roleInput.description || '').trim(),
          isSystem: false,
          permissions: nextPermissions,
        };

    setDb((prev) => {
      const roles = Array.isArray(prev.roles) && prev.roles.length > 0 ? prev.roles : buildDefaultRoles();
      const existsInPrev = roles.some((r) => r.id === savedRole.id);
      const nextRoles = existsInPrev
        ? roles.map((r) => (r.id === savedRole.id ? savedRole : r))
        : [...roles, savedRole];

      const nextUsers =
        existing && existing.name !== savedRole.name
          ? prev.users.map((u) => (u.role === existing.name ? { ...u, role: savedRole.name } : u))
          : prev.users;

      return {
        ...prev,
        roles: nextRoles,
        users: nextUsers,
        auditLogs: [
          pushAudit(
            prev,
            'Administration',
            existsInPrev ? 'Updated Role' : 'Created Role',
            savedRole.name,
            `${existsInPrev ? 'Updated permissions/details for' : 'Created'} role: ${savedRole.name}`
          ),
          ...(prev.auditLogs || []).slice(0, 199),
        ],
      };
    });

    toast(`Role "${savedRole.name}" saved successfully.`, 'success');
    return savedRole;
  }, [db.roles, toast, activeUser]);

  const deleteRole = useCallback((roleId) => {
    const roles = Array.isArray(db.roles) ? db.roles : [];
    const target = roles.find((r) => r.id === roleId);
    if (!target) {
      toast('Role not found.', 'error');
      return false;
    }
    if (target.isSystem || target.name === 'Admin') {
      toast('System Admin role cannot be deleted.', 'error');
      return false;
    }
    const assignedCount = (db.users || []).filter((u) => u.role === target.name).length;
    if (assignedCount > 0) {
      toast(`Cannot delete "${target.name}" because ${assignedCount} user${assignedCount > 1 ? 's are' : ' is'} assigned to it.`, 'error');
      return false;
    }

    setDb((prev) => ({
      ...prev,
      roles: (prev.roles || []).filter((r) => r.id !== roleId),
      auditLogs: [
        pushAudit(prev, 'Administration', 'Deleted Role', target.name, `Removed custom role: ${target.name}`),
        ...(prev.auditLogs || []).slice(0, 199),
      ],
    }));

    toast(`Role "${target.name}" deleted.`, 'info');
    return true;
  }, [db.roles, db.users, toast, activeUser]);

  const assignUserRole = useCallback((userId, roleName) => {
    const target = (db.users || []).find((u) => u.id === userId);
    if (!target) {
      toast('User not found.', 'error');
      return false;
    }
    if (target.role === roleName) return true;

    const isAdminRemoval = target.role === 'Admin' && roleName !== 'Admin';
    if (isAdminRemoval) {
      const adminCount = (db.users || []).filter((u) => u.role === 'Admin').length;
      if (adminCount <= 1) {
        toast('At least one user must remain assigned to the Admin role.', 'error');
        return false;
      }
    }

    setDb((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, role: roleName } : u)),
      auditLogs: [
        pushAudit(prev, 'Administration', 'Changed User Role', target.name, `Changed role from ${target.role} to ${roleName}`),
        ...(prev.auditLogs || []).slice(0, 199),
      ],
    }));

    toast(`Updated ${target.name}'s role to ${roleName}.`, 'success');
    return true;
  }, [db.users, toast, activeUser]);

  const activeUserObj = useMemo(() => {
    return (db.users || []).find((u) => u.name === activeUser) || (db.users || [])[0] || null;
  }, [db.users, activeUser]);

  const activeRoleObj = useMemo(() => {
    const roles = Array.isArray(db.roles) && db.roles.length > 0 ? db.roles : buildDefaultRoles();
    const match = roles.find((r) => r.name === activeUserObj?.role);
    return match || roles.find((r) => r.isSystem || r.name === 'Admin') || roles[0];
  }, [db.roles, activeUserObj]);

  const can = useCallback((moduleId, action = 'view') => {
    if (!activeRoleObj) return true;
    if (activeRoleObj.isSystem || activeRoleObj.name === 'Admin') return true;
    return Boolean(activeRoleObj.permissions?.[moduleId]?.[action]);
  }, [activeRoleObj]);

  const kpis = useMemo(() => calculateDashboardKPIs(db), [db]);

  const activeInvoice = useMemo(
    () => (activeInvoiceId ? db.salesInvoices.find((i) => i.id === activeInvoiceId) || null : null),
    [activeInvoiceId, db.salesInvoices]
  );

  const value = {
    db,
    kpis,
    toasts,
    toast,
    dismissToast,
    confirmState,
    askConfirm,
    activeUser,
    setActiveUser,
    activeUserObj,
    activeRoleObj,
    can,
    activeInvoice,
    invoiceAutoPrint,
    openInvoicePreview,
    closeInvoicePreview,
    resetDemoData,
    saveRecord,
    deleteRecord,
    updateSettings,
    saveRole,
    deleteRole,
    assignUserRole,
    createPurchase,
    cancelPurchase,
    createPurchaseReturn,
    createStockAdjustment,
    changeMaterialBucket,
    createProductionBatch,
    recordBatchOutput,
    approveBatchQC,
    recordPacking,
    createSalesOrder,
    createSalesInvoice,
    cancelSalesInvoice,
    createSalesReturn,
    recordCustomerReceipt,
    recordSupplierPayment,
  };

  return <ErpContext.Provider value={value}>{children}</ErpContext.Provider>;
}

export function useErp() {
  const ctx = useContext(ErpContext);
  if (!ctx) throw new Error('useErp must be used inside ErpProvider');
  return ctx;
}
