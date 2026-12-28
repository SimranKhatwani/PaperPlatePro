/**
 * @file Module 7: Production — Pending for Production, Work in Process, Packaging.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, PageHeader, SectionTabs, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate } from '../../utils/calculations.js';

export function ProductionModule() {
  const { activeBranchId } = useAuth();
  const [tab, setTab] = useState('pending');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      if (tab === 'pending') setRows(extractItems(await api.get('/work-orders', { params: { ...params, status: 'PENDING' } })));
      if (tab === 'wip') setRows(extractItems(await api.get('/work-orders', { params: { ...params, status: 'WORK_IN_PROCESS' } })));
      if (tab === 'packaging') setRows(extractItems(await api.get('/packaging', { params })));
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

  const woColumns = [
    { key: 'work_order_number', label: 'WO #' },
    { key: 'sales_order_id', label: 'Sales Order', render: (r) => r.sales_order_id || 'Internal' },
    { key: 'planned_qty', label: 'Planned Qty' },
    { key: 'bom', label: 'BOM Snapshot', render: (r) => `${(r.BOM_snapshot_embedded || []).length} items` },
    { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
  ];

  const pkgColumns = [
    { key: 'packaging_id', label: 'Packaging ID' },
    { key: 'packaging_date', label: 'Date', render: (r) => formatDate(r.packaging_date) },
    { key: 'production_id', label: 'Production ID' },
    { key: 'location_id', label: 'FG Location' },
    { key: 'packed_qty', label: 'Packed Qty' },
    { key: 'packaging_type', label: 'Type' },
    { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Production"
        subtitle="Pending for production, work in process, and packaging into finished goods inventory."
        actions={<Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>}
      />
      <SectionTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'pending', label: 'Pending for Production' },
          { id: 'wip', label: 'Work in Process' },
          { id: 'packaging', label: 'Packaging' },
        ]}
      />
      <LiveTable columns={tab === 'packaging' ? pkgColumns : woColumns} rows={rows} loading={loading} error={error} onRefresh={load} />
    </div>
  );
}
