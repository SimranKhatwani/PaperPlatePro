/**
 * @file Module 12: User & Permissions — Users, embedded Roles & Permissions, and Branch Access.
 * Uses code-based backend RBAC embedded inside USER (no separate ROLE or PERMISSION collection).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, PageHeader, SectionTabs, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';

export function UsersPermissionsModule() {
  const { user, permissions, branches } = useAuth();
  const [tab, setTab] = useState('users');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (tab === 'users') setRows(extractItems(await api.get('/users')));
      if (tab === 'branches') setRows(extractItems(await api.get('/branches')));
    } catch (err) {
      setError(err.message);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    if (tab !== 'roles') load();
  }, [tab, load]);

  const userCols = [
    { key: 'user_id', label: 'User ID' },
    { key: 'name', label: 'Name' },
    { key: 'email', label: 'Email' },
    { key: 'roles', label: 'Embedded Roles', render: (r) => (r.role_assignments_embedded || []).map((x) => x.role_name).join(', ') || '—' },
    { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
  ];

  const branchCols = [
    { key: 'branch_id', label: 'Branch ID' },
    { key: 'branch_name', label: 'Branch Name' },
    { key: 'address', label: 'Address' },
    { key: 'GSTIN', label: 'GSTIN' },
    { key: 'is_active', label: 'Status', render: (r) => <StatusText value={r.is_active ? 'ACTIVE' : 'INACTIVE'} /> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="User & Permissions"
        subtitle="Tenant users, backend-enforced embedded roles & permissions, and branch access."
        actions={tab !== 'roles' ? <Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button> : null}
      />
      <SectionTabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'users', label: 'Users' },
          { id: 'roles', label: 'Roles and Permissions' },
          { id: 'branches', label: 'Branch Access' },
        ]}
      />

      {tab === 'users' && <LiveTable columns={userCols} rows={rows} loading={loading} error={error} onRefresh={load} />}
      {tab === 'branches' && <LiveTable columns={branchCols} rows={rows} loading={loading} error={error} onRefresh={load} />}

      {tab === 'roles' && (
        <div className="bg-white border border-[#E2E7EE] rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#0F1E36]">Your Assigned Roles</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Roles and permissions are stored as embedded assignments inside USER and verified server-side on every API call.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(user?.role_assignments_embedded || []).map((r, idx) => (
                <span key={idx} className="px-2.5 py-1 rounded bg-[#EEF5F2] text-[#174236] border border-[#CFE2DA] text-xs font-medium">
                  {r.role_name} · {r.branch_scope}{r.branch_id ? ` (${r.branch_id})` : ''}
                </span>
              ))}
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#0F1E36]">Accessible Branches ({branches.length})</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {branches.map((b) => (
                <span key={b.branch_id} className="px-2.5 py-1 rounded bg-slate-100 text-slate-700 text-xs">{b.branch_name} ({b.branch_id})</span>
              ))}
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#0F1E36]">Effective Permissions ({permissions.length})</h3>
            <div className="mt-2 flex flex-wrap gap-1.5 max-h-60 overflow-y-auto">
              {permissions.map((p) => (
                <span key={p} className="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700">{p}</span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
