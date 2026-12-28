/**
 * @file Module 3: Purchase — Purchase Orders, GRN, Supplier Outstanding.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, PageHeader, SectionTabs, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';

export function PurchaseModule() {
  const { activeBranchId, can, toast } = useAuth();
  const [tab, setTab] = useState('pos');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (tab === 'pos') {
        setRows(extractItems(await api.get('/purchase-orders', { params: { branch_id: activeBranchId || undefined } })));
      } else if (tab === 'grns') {
        setRows(extractItems(await api.get('/grns', { params: { branch_id: activeBranchId || undefined } })));
      } else {
        const suppliers = extractItems(await api.get('/suppliers', { params: { limit: 100 } }));
        const balances = await Promise.all(
          suppliers.map(async (s) => {
            const detail = await api.get(`/suppliers/${s.supplier_id}`);
            return { ...s, ...(detail.data?.balance || {}) };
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
  }, [load]);

  const approvePo = async (poId) => {
    try {
      await api.post(`/purchase-orders/${poId}/approve`);
      toast('Purchase order approved.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const columnsMap = {
    pos: [
      { key: 'po_number', label: 'PO #' },
      { key: 'po_date', label: 'Date', render: (r) => formatDate(r.po_date) },
      { key: 'supplier_id', label: 'Supplier ID' },
      { key: 'total_amount', label: 'Amount', render: (r) => formatINR(r.total_amount) },
      { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) =>
          r.status === 'DRAFT' && can('purchase_orders:approve') ? (
            <Button size="sm" variant="primary" onClick={() => approvePo(r.po_id)}>Approve</Button>
          ) : null,
      },
    ],
    grns: [
      { key: 'grn_number', label: 'GRN #' },
      { key: 'received_date', label: 'Date', render: (r) => formatDate(r.received_date) },
      { key: 'po_id', label: 'PO ID' },
      { key: 'supplier_bill_number', label: 'Supplier Bill #' },
      { key: 'bill_amount', label: 'Bill Amount', render: (r) => formatINR(r.bill_amount) },
      { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
    ],
    outstanding: [
      { key: 'supplier_name', label: 'Supplier' },
      { key: 'total_billed', label: 'Total Billed', render: (r) => formatINR(r.total_billed || 0) },
      { key: 'total_paid', label: 'Paid', render: (r) => formatINR(r.total_paid || 0) },
      { key: 'total_purchase_returns', label: 'Returns', render: (r) => formatINR(r.total_purchase_returns || 0) },
      { key: 'outstanding_balance', label: 'Outstanding', render: (r) => formatINR(r.outstanding_balance || 0) },
    ],
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Purchase"
        subtitle="Purchase orders, goods receipt notes (GRN), and supplier outstanding balances."
        actions={<Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>}
      />
      <SectionTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'pos', label: 'Purchase Orders' },
          { id: 'grns', label: 'GRN' },
          { id: 'outstanding', label: 'Supplier Outstanding' },
        ]}
      />
      <LiveTable columns={columnsMap[tab]} rows={rows} loading={loading} error={error} onRefresh={load} />
    </div>
  );
}
