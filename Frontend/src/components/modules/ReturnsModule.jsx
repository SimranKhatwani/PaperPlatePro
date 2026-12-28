/**
 * @file Module 9: Returns — Sales returns & purchase returns backed by /api/v1/returns.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, PageHeader, SectionTabs, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';

export function ReturnsModule() {
  const { activeBranchId, can, toast } = useAuth();
  const [tab, setTab] = useState('all');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      if (tab === 'sales') params.return_type = 'SALES_RETURN';
      if (tab === 'purchase') params.return_type = 'PURCHASE_RETURN';
      setRows(extractItems(await api.get('/returns', { params })));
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

  const approveReturn = async (id) => {
    try {
      await api.post(`/returns/${id}/approve`, {});
      toast('Return approved and stock updated.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const columns = [
    { key: 'return_number', label: 'Return #' },
    { key: 'return_date', label: 'Date', render: (r) => formatDate(r.return_date) },
    { key: 'return_type', label: 'Type' },
    { key: 'source_id', label: 'Source Doc' },
    { key: 'total_amount', label: 'Amount', render: (r) => formatINR(r.total_amount) },
    { key: 'reason', label: 'Reason' },
    { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) =>
        r.status === 'DRAFT' && can('returns:approve') ? (
          <Button size="sm" variant="primary" onClick={() => approveReturn(r.return_id)}>Approve</Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Returns"
        subtitle="Sales returns (vs tax invoices) and purchase returns (vs GRNs)."
        actions={<Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>}
      />
      <SectionTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'all', label: 'All Returns' },
          { id: 'sales', label: 'Sales Returns' },
          { id: 'purchase', label: 'Purchase Returns' },
        ]}
      />
      <LiveTable columns={columns} rows={rows} loading={loading} error={error} onRefresh={load} />
    </div>
  );
}
