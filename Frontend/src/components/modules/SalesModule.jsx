/**
 * @file Module 6: Sales & Billing — Sales Orders, Tax Invoices, Customer Outstanding.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, PageHeader, SectionTabs, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate, formatINR } from '../../utils/calculations.js';

export function SalesModule() {
  const { activeBranchId, can, toast } = useAuth();
  const [tab, setTab] = useState('orders');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      if (tab === 'orders') {
        setRows(extractItems(await api.get('/sales-orders', { params })));
      } else if (tab === 'invoices') {
        setRows(extractItems(await api.get('/sales-invoices', { params })));
      } else {
        const customers = extractItems(await api.get('/customers', { params: { limit: 100 } }));
        const balances = await Promise.all(
          customers.map(async (c) => {
            const detail = await api.get(`/customers/${c.customer_id}`);
            return { ...c, ...(detail.data?.balance || {}) };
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

  const confirmOrder = async (id) => {
    try {
      await api.post(`/sales-orders/${id}/confirm`);
      toast('Sales order confirmed.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const postInvoice = async (id) => {
    try {
      await api.post(`/sales-invoices/${id}/post`);
      toast('Tax invoice posted.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const columnsMap = {
    orders: [
      { key: 'order_number', label: 'Order #' },
      { key: 'order_date', label: 'Date', render: (r) => formatDate(r.order_date) },
      { key: 'customer_id', label: 'Customer ID' },
      { key: 'total_amount', label: 'Amount', render: (r) => formatINR(r.total_amount) },
      { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) =>
          r.status === 'DRAFT' && can('sales_orders:approve') ? (
            <Button size="sm" variant="primary" onClick={() => confirmOrder(r.sales_order_id)}>Confirm</Button>
          ) : null,
      },
    ],
    invoices: [
      { key: 'invoice_number', label: 'Invoice #' },
      { key: 'invoice_date', label: 'Date', render: (r) => formatDate(r.invoice_date) },
      { key: 'taxable_amount', label: 'Taxable', render: (r) => formatINR(r.taxable_amount) },
      { key: 'CGST', label: 'CGST', render: (r) => formatINR(r.CGST) },
      { key: 'SGST', label: 'SGST', render: (r) => formatINR(r.SGST) },
      { key: 'IGST', label: 'IGST', render: (r) => formatINR(r.IGST) },
      { key: 'grand_total', label: 'Total', render: (r) => formatINR(r.grand_total) },
      { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) =>
          r.status === 'DRAFT' && can('invoices:post') ? (
            <Button size="sm" variant="primary" onClick={() => postInvoice(r.invoice_id)}>Post</Button>
          ) : null,
      },
    ],
    outstanding: [
      { key: 'customer_name', label: 'Customer' },
      { key: 'total_invoiced', label: 'Invoiced', render: (r) => formatINR(r.total_invoiced || 0) },
      { key: 'total_received', label: 'Received', render: (r) => formatINR(r.total_received || 0) },
      { key: 'total_sales_returns', label: 'Returns', render: (r) => formatINR(r.total_sales_returns || 0) },
      { key: 'outstanding_balance', label: 'Outstanding', render: (r) => formatINR(r.outstanding_balance || 0) },
    ],
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sales & Billing"
        subtitle="Sales orders, GST tax invoices, and customer outstanding balances."
        actions={<Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>}
      />
      <SectionTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'orders', label: 'Sales Orders' },
          { id: 'invoices', label: 'Tax Invoices' },
          { id: 'outstanding', label: 'Customer Outstanding' },
        ]}
      />
      <LiveTable columns={columnsMap[tab]} rows={rows} loading={loading} error={error} onRefresh={load} />
    </div>
  );
}
