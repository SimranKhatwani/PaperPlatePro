/**
 * @file Module 8: Delivery & Dispatch — Vehicle Dispatches and Delivery Register.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, PageHeader, SectionTabs, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate } from '../../utils/calculations.js';

export function DispatchModule() {
  const { activeBranchId, can, toast } = useAuth();
  const [tab, setTab] = useState('dispatches');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      if (tab === 'dispatches') setRows(extractItems(await api.get('/dispatches', { params })));
      else setRows(extractItems(await api.get('/deliveries', { params })));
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

  const markDelivered = async (deliveryId) => {
    try {
      await api.patch(`/deliveries/${deliveryId}/status`, { delivery_status: 'DELIVERED' });
      toast('Marked as delivered.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const columnsMap = {
    dispatches: [
      { key: 'dispatch_number', label: 'Dispatch #' },
      { key: 'dispatch_date', label: 'Date', render: (r) => formatDate(r.dispatch_date) },
      { key: 'vehicle_number', label: 'Vehicle' },
      { key: 'driver_name', label: 'Driver' },
      { key: 'driver_phone', label: 'Phone' },
      { key: 'invoices', label: 'Invoices', render: (r) => (r.invoice_references_embedded || []).length },
      { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
    ],
    deliveries: [
      { key: 'delivery_number', label: 'Delivery #' },
      { key: 'delivery_date', label: 'Date', render: (r) => formatDate(r.delivery_date) },
      { key: 'dispatch_id', label: 'Dispatch ID' },
      { key: 'receiver_name', label: 'Receiver' },
      { key: 'delivery_address', label: 'Address' },
      { key: 'delivery_status', label: 'Status', render: (r) => <StatusText value={r.delivery_status} /> },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) =>
          r.delivery_status !== 'DELIVERED' && can('delivery:update') ? (
            <Button size="sm" variant="primary" onClick={() => markDelivered(r.delivery_id)}>Mark Delivered</Button>
          ) : null,
      },
    ],
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Delivery & Dispatch"
        subtitle="Vehicle dispatches and delivery tracking register."
        actions={<Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>}
      />
      <SectionTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'dispatches', label: 'Vehicle Dispatches' },
          { id: 'deliveries', label: 'Delivery Register' },
        ]}
      />
      <LiveTable columns={columnsMap[tab]} rows={rows} loading={loading} error={error} onRefresh={load} />
    </div>
  );
}
