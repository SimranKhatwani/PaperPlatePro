/**
 * @file Module 4: Quality Control (QC) — Inbound QC, Outbound QC, Passed Stock, Rejected Stock.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, PageHeader, SectionTabs, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';

export function QualityControlModule() {
  const { activeBranchId, can, toast } = useAuth();
  const [tab, setTab] = useState('inbound');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { branch_id: activeBranchId || undefined, limit: 100 };
      if (tab === 'inbound') params.qc_type = 'INBOUND';
      if (tab === 'outbound') params.qc_type = 'OUTBOUND';
      const items = extractItems(await api.get('/qc-inspections', { params }));
      if (tab === 'passed') setRows(items.filter((i) => Number(i.passed_qty) > 0));
      else if (tab === 'rejected') setRows(items.filter((i) => Number(i.rejected_qty) > 0));
      else setRows(items);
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

  const approveQc = async (qcId) => {
    try {
      await api.post(`/qc-inspections/${qcId}/approve`, {});
      toast('QC inspection finalized.');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const columns = [
    { key: 'qc_id', label: 'QC ID' },
    { key: 'qc_type', label: 'Type' },
    { key: 'ref', label: 'Reference', render: (r) => r.grn_id || r.production_id || '—' },
    { key: 'inspected_qty', label: 'Inspected' },
    { key: 'passed_qty', label: 'Passed' },
    { key: 'rejected_qty', label: 'Rejected' },
    { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) =>
        r.status === 'PENDING' && can('qc:approve') ? (
          <Button size="sm" variant="primary" onClick={() => approveQc(r.qc_id)}>Approve</Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Quality Control (QC)"
        subtitle="Inbound GRN inspections, outbound production inspections, passed and rejected stock."
        actions={<Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>}
      />
      <SectionTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'inbound', label: 'Inbound QC' },
          { id: 'outbound', label: 'Outbound QC' },
          { id: 'passed', label: 'Passed Stock' },
          { id: 'rejected', label: 'Rejected Stock' },
        ]}
      />
      <LiveTable columns={columns} rows={rows} loading={loading} error={error} onRefresh={load} />
    </div>
  );
}
