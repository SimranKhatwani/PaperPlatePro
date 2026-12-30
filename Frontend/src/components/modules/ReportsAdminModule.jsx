/**
 * @file Module 11: Reports & Administration — Reports, Business Settings, Audit History.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Save } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, PageHeader, sanitizePhone, SectionTabs, selectClass } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';
import { formatDate } from '../../utils/calculations.js';
import { shortId } from '../../utils/formatId.js';

export function ReportsAdminModule() {
  const { activeBranchId, can, toast } = useAuth();
  const [tab, setTab] = useState('reports');
  const [reportType, setReportType] = useState('sales');
  const [rows, setRows] = useState([]);
  const [tenantForm, setTenantForm] = useState({ business_name: '', phone: '', GSTIN: '', PAN: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (tab === 'reports') {
        const res = await api.get(`/reports/${reportType}`, { params: { branch_id: activeBranchId || undefined } });
        setRows(extractItems(res));
      } else if (tab === 'settings') {
        const res = await api.get('/tenants/me');
        const t = res.data?.tenant || {};
        setTenantForm({ business_name: t.business_name || '', phone: t.phone || '', GSTIN: t.GSTIN || '', PAN: t.PAN || '' });
      } else {
        const res = await api.get('/audit-logs', { params: { limit: 100 } });
        setRows(extractItems(res));
      }
    } catch (err) {
      setError(err.message);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [tab, reportType, activeBranchId]);

  useEffect(() => {
    load();
  }, [load]);

  const saveSettings = async (e) => {
    e.preventDefault();
    try {
      await api.put('/tenants/me', tenantForm);
      toast('Business settings updated.');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const reportColumns = rows.length
    ? Object.keys(rows[0])
        .filter((k) => typeof rows[0][k] !== 'object')
        .slice(0, 7)
        .map((k) => ({ key: k, label: k.replace(/_/g, ' ') }))
    : [{ key: 'id', label: 'Record' }];

  const auditColumns = [
    { key: 'created_at', label: 'Timestamp', render: (r) => formatDate(r.created_at) },
    { key: 'module', label: 'Module' },
    { key: 'action', label: 'Action' },
    { key: 'record_id', label: 'Record', render: (r) => <span className="font-mono text-[12.5px] font-semibold text-[#174236]" title={r.record_id}>{shortId(r.record_id)}</span> },
    { key: 'user_id', label: 'User', render: (r) => <span className="font-mono text-[12.5px] text-slate-700" title={r.user_id}>{shortId(r.user_id)}</span> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Administration"
        subtitle="Live operational reports, business settings, and immutable audit history."
        actions={<Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>}
      />
      <SectionTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'reports', label: 'Reports' },
          { id: 'settings', label: 'Business Settings' },
          { id: 'audit', label: 'Audit History' },
        ]}
      />

      {tab === 'reports' && (
        <div className="space-y-4">
          <div className="max-w-xs">
            <select className={selectClass} value={reportType} onChange={(e) => setReportType(e.target.value)}>
              <option value="sales">Sales Invoices Report</option>
              <option value="purchases">Purchase Orders Report</option>
              <option value="qc">QC Inspections Report</option>
              <option value="production">Production Report</option>
              <option value="returns">Returns Report</option>
              <option value="payments">Payments Report</option>
              <option value="adjustments">Financial Adjustments Report</option>
              <option value="deliveries">Deliveries Report</option>
            </select>
          </div>
          <LiveTable columns={reportColumns} rows={rows} loading={loading} error={error} onRefresh={load} />
        </div>
      )}

      {tab === 'settings' && (
        <form onSubmit={saveSettings} className="bg-white border border-[#E2E7EE] rounded-lg p-5 max-w-xl space-y-4">
          <Field label="Business Name" required><input className={inputClass} required value={tenantForm.business_name} onChange={(e) => setTenantForm({ ...tenantForm, business_name: e.target.value })} /></Field>
          <Field label="Phone" required hint="10 digits only"><input type="tel" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" title="Enter a valid 10-digit phone number" placeholder="9876543210" className={inputClass} required value={tenantForm.phone} onChange={(e) => setTenantForm({ ...tenantForm, phone: sanitizePhone(e.target.value) })} /></Field>
          <Field label="GSTIN"><input className={inputClass} value={tenantForm.GSTIN} onChange={(e) => setTenantForm({ ...tenantForm, GSTIN: e.target.value })} /></Field>
          <Field label="PAN"><input className={inputClass} value={tenantForm.PAN} onChange={(e) => setTenantForm({ ...tenantForm, PAN: e.target.value })} /></Field>
          {can('settings:manage') && (
            <Button type="submit" variant="primary"><Save className="w-4 h-4" /> Save Settings</Button>
          )}
        </form>
      )}

      {tab === 'audit' && (
        <LiveTable columns={auditColumns} rows={rows} loading={loading} error={error} onRefresh={load} />
      )}
    </div>
  );
}
