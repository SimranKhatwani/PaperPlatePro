/**
 * @file Module 1: Dashboard — live KPIs from GET /api/v1/dashboard.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, KpiCard, PageHeader } from '../ui/Primitives.jsx';
import { formatINR, formatQty } from '../../utils/calculations.js';

export function DashboardModule({ onNavigate }) {
  const { activeBranchId } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/dashboard', { params: { branch_id: activeBranchId || undefined } });
      setData(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeBranchId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dashboard"
        subtitle="Live operational KPIs calculated directly from MongoDB."
        actions={
          <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        }
      />

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-700">{error}</div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Total Customers" value={data?.total_customers ?? '—'} onClick={() => onNavigate('master-data')} />
        <KpiCard label="Total Suppliers" value={data?.total_suppliers ?? '—'} onClick={() => onNavigate('master-data')} />
        <KpiCard label="Sales Summary" value={formatINR(data?.sales_summary?.total_amount || 0)} subtext={`${data?.sales_summary?.count || 0} posted invoices`} tone="accent" onClick={() => onNavigate('sales')} />
        <KpiCard label="Purchase Summary" value={formatINR(data?.purchase_summary?.total_amount || 0)} subtext={`${data?.purchase_summary?.count || 0} purchase orders`} onClick={() => onNavigate('purchase')} />

        <KpiCard label="Raw Material Stock" value={formatQty(data?.raw_material_stock || 0, '')} onClick={() => onNavigate('inventory')} />
        <KpiCard label="Finished Goods Stock" value={formatQty(data?.finished_goods_stock || 0, '')} onClick={() => onNavigate('inventory')} />
        <KpiCard label="Pending QC" value={data?.pending_qc ?? '—'} subtext={`Rejected: ${data?.rejected_stock ?? 0}`} onClick={() => onNavigate('qc')} />
        <KpiCard label="Pending Deliveries" value={data?.pending_deliveries ?? '—'} onClick={() => onNavigate('dispatch')} />

        <KpiCard label="Pending Production" value={data?.pending_production ?? '—'} onClick={() => onNavigate('production')} />
        <KpiCard label="Work in Process" value={data?.work_in_progress ?? '—'} onClick={() => onNavigate('production')} />
        <KpiCard label="Customer Outstanding" value={formatINR(data?.customer_outstanding || 0)} onClick={() => onNavigate('sales')} />
        <KpiCard label="Supplier Outstanding" value={formatINR(data?.supplier_outstanding || 0)} onClick={() => onNavigate('purchase')} />
      </div>
    </div>
  );
}
