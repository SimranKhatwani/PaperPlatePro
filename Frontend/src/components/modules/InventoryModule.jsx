/**
 * @file Module 5: Inventory & Stock — Raw Materials, Finished Goods, Roll Traceability, Stock Ledger, Stock Locations.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, PageHeader, SectionTabs, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate } from '../../utils/calculations.js';

export function InventoryModule() {
  const { activeBranchId } = useAuth();
  const [tab, setTab] = useState('rawMaterials');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      if (tab === 'rawMaterials') setRows(extractItems(await api.get('/raw-materials', { params })));
      if (tab === 'finishedGoods') setRows(extractItems(await api.get('/finished-goods', { params })));
      if (tab === 'rolls') setRows(extractItems(await api.get('/rolls', { params })));
      if (tab === 'ledger') setRows(extractItems(await api.get('/stock-ledger', { params })));
      if (tab === 'locations') setRows(extractItems(await api.get('/stock-locations', { params })));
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

  const columnsMap = {
    rawMaterials: [
      { key: 'material_id', label: 'ID' },
      { key: 'material_name', label: 'Raw Material' },
      { key: 'unit', label: 'Unit' },
      { key: 'reorder_level', label: 'Reorder Level' },
      { key: 'current_stock', label: 'Current Stock' },
      { key: 'is_low_stock', label: 'Alert', render: (r) => <StatusText value={r.is_low_stock ? 'LOW' : 'OK'} /> },
    ],
    finishedGoods: [
      { key: 'product_id', label: 'ID' },
      { key: 'product_name', label: 'Finished Good' },
      { key: 'size', label: 'Size' },
      { key: 'unit', label: 'Unit' },
      { key: 'current_stock', label: 'Current Stock' },
    ],
    rolls: [
      { key: 'roll_number', label: 'Roll #' },
      { key: 'material_id', label: 'Material ID' },
      { key: 'received_weight', label: 'Received' },
      { key: 'consumed_weight', label: 'Consumed' },
      { key: 'remaining_weight', label: 'Remaining' },
      { key: 'loc', label: 'Current Location', render: (r) => r.current_location?.location_name || r.current_location?.location_id || '—' },
      { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
    ],
    ledger: [
      { key: 'transaction_date', label: 'Date', render: (r) => formatDate(r.transaction_date) },
      { key: 'transaction_type', label: 'Type' },
      { key: 'item_type', label: 'Item Type' },
      { key: 'item_id', label: 'Item ID' },
      { key: 'location_id', label: 'Location' },
      { key: 'quantity_in', label: 'In' },
      { key: 'quantity_out', label: 'Out' },
      { key: 'balance_qty', label: 'Balance' },
    ],
    locations: [
      { key: 'location_code', label: 'Code' },
      { key: 'location_name', label: 'Location Name' },
      { key: 'location_type', label: 'Type' },
      { key: 'branch_id', label: 'Branch ID' },
      { key: 'is_active', label: 'Status', render: (r) => <StatusText value={r.is_active ? 'ACTIVE' : 'INACTIVE'} /> },
    ],
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inventory & Stock"
        subtitle="Stock levels derived from the immutable stock ledger, roll traceability, and branch locations."
        actions={<Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>}
      />
      <SectionTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'rawMaterials', label: 'Raw Materials' },
          { id: 'finishedGoods', label: 'Finished Goods' },
          { id: 'rolls', label: 'Roll Traceability' },
          { id: 'ledger', label: 'Stock Ledger' },
          { id: 'locations', label: 'Stock Locations' },
        ]}
      />
      <LiveTable columns={columnsMap[tab]} rows={rows} loading={loading} error={error} onRefresh={load} />
    </div>
  );
}
