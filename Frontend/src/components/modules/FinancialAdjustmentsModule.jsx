/**
 * @file Module 10: Financial Adjustments — Customer/Supplier Credit & Debit notes.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, PageHeader, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';

export function FinancialAdjustmentsModule() {
  const { activeBranchId, can, toast } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setRows(extractItems(await api.get('/financial-adjustments', { params: { branch_id: activeBranchId || undefined, limit: 100 } })));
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

  const postAdjustment = async (id) => {
    try {
      await api.post(`/financial-adjustments/${id}/post`);
      toast('Adjustment posted.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const columns = [
    { key: 'adjustment_number', label: 'Adjustment #' },
    { key: 'adjustment_date', label: 'Date', render: (r) => formatDate(r.adjustment_date) },
    { key: 'adjustment_type', label: 'Type' },
    { key: 'party', label: 'Party ID', render: (r) => r.customer_id || r.supplier_id || '—' },
    { key: 'reference_id', label: 'Reference' },
    { key: 'amount', label: 'Amount', render: (r) => formatINR(r.amount) },
    { key: 'reason', label: 'Reason' },
    { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) =>
        r.status === 'DRAFT' && can('financial_adjustments:approve') ? (
          <Button size="sm" variant="primary" onClick={() => postAdjustment(r.adjustment_id)}>Post</Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Financial Adjustments"
        subtitle="Customer and supplier credit/debit adjustments with GST breakdown."
        actions={<Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>}
      />
      <LiveTable columns={columns} rows={rows} loading={loading} error={error} onRefresh={load} />
    </div>
  );
}
