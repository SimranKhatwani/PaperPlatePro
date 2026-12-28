/**
 * @file Module 12: User & Permissions — User CRUD, embedded role assignment,
 * backend RBAC permissions view, and Branch CRUD/status.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Eye, EyeOff, Pencil, Power, ShieldPlus, Lock } from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, inputClass, Modal, PageHeader, PasswordInput, sanitizePhone, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';

const SYSTEM_ROLES = [
  'TENANT_ADMIN', 'BRANCH_MANAGER', 'PURCHASE_MANAGER', 'INVENTORY_MANAGER',
  'PRODUCTION_MANAGER', 'QC_MANAGER', 'SALES_MANAGER', 'ACCOUNTANT', 'DISPATCH_MANAGER', 'STAFF',
];

export function UsersPermissionsModule() {
  const { user, permissions, branches, can, toast, askConfirm, refreshSession } = useAuth();
  const [tab, setTab] = useState('users');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [userOpen, setUserOpen] = useState(false);
  const [userForm, setUserForm] = useState({ name: '', email: '', phone: '', address: '', password: '', role_name: 'STAFF', branch_id: '' });

  const [branchOpen, setBranchOpen] = useState(false);
  const [branchForm, setBranchForm] = useState({ branch_name: '', address: '', GSTIN: '' });

  const [viewUser, setViewUser] = useState(null);
  const [showViewPassword, setShowViewPassword] = useState(false);
  // In-memory only (cleared on reload): holds passwords just created/reset in this session
  const [sessionPasswords, setSessionPasswords] = useState({});
  const [editUser, setEditUser] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', email: '', phone: '', address: '', password: '' });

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

  const createUser = async (e) => {
    e.preventDefault();
    const cleanPhone = sanitizePhone(userForm.phone);
    if (cleanPhone && cleanPhone.length !== 10) {
      toast('Phone number must be exactly 10 digits.', 'error');
      return;
    }
    const cleanRole = String(userForm.role_name || '').trim().toUpperCase().replace(/\s+/g, '_');
    if (cleanRole.length < 2) {
      toast('Please select or enter a valid role name.', 'error');
      return;
    }
    try {
      const res = await api.post('/users', {
        name: userForm.name.trim(),
        email: userForm.email.trim(),
        phone: cleanPhone,
        address: userForm.address.trim(),
        password: userForm.password,
        role_assignments_embedded: [{
          role_name: cleanRole,
          branch_scope: cleanRole === 'TENANT_ADMIN' ? 'ALL' : 'ASSIGNED',
          branch_id: cleanRole === 'TENANT_ADMIN' ? null : userForm.branch_id,
          assigned_permissions: [],
        }],
      });
      const createdId = res?.data?.user_id;
      if (createdId && userForm.password) {
        setSessionPasswords((prev) => ({ ...prev, [createdId]: userForm.password }));
      }
      toast('User created.');
      setUserOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const openViewUser = async (u) => {
    setShowViewPassword(false);
    setViewUser(u);
    try {
      const res = await api.get(`/users/${u.user_id}`);
      if (res?.data) setViewUser(res.data);
    } catch {
      // keep existing row snapshot
    }
  };

  const openEditUser = (u) => {
    setEditUser(u);
    setEditForm({
      name: u.name || '',
      email: u.email || '',
      phone: u.phone || '',
      address: u.address || '',
      password: '',
    });
    setRoleForm({
      role_name: 'BRANCH_MANAGER',
      branch_id: branches[0]?.branch_id || '',
      branch_scope: 'ASSIGNED',
    });
  };

  const saveEditUser = async (e) => {
    e.preventDefault();
    const cleanPhone = sanitizePhone(editForm.phone);
    if (cleanPhone && cleanPhone.length !== 10) {
      toast('Phone number must be exactly 10 digits.', 'error');
      return;
    }
    if (editForm.password && editForm.password.length < 8) {
      toast('New password must be at least 8 characters.', 'error');
      return;
    }
    const payload = {
      name: editForm.name.trim(),
      email: editForm.email.trim(),
      phone: cleanPhone,
      address: editForm.address.trim(),
    };
    if (editForm.password) payload.password = editForm.password;
    try {
      await api.put(`/users/${editUser.user_id}`, payload);
      if (editForm.password) {
        setSessionPasswords((prev) => ({ ...prev, [editUser.user_id]: editForm.password }));
      }
      toast(editForm.password ? 'User details and password updated.' : 'User updated.');
      setEditUser(null);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const toggleUserStatus = async (u) => {
    const next = u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const ok = await askConfirm({ title: `Set user ${next}?`, message: `Change status for ${u.name}?`, confirmLabel: 'Update', danger: next === 'INACTIVE' });
    if (!ok) return;
    try {
      await api.patch(`/users/${u.user_id}/status`, { status: next });
      toast(`User status updated to ${next}.`);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const [roleForm, setRoleForm] = useState({ role_name: 'BRANCH_MANAGER', branch_id: '', branch_scope: 'ASSIGNED' });

  const assignRoleInline = async () => {
    if (!editUser) return;
    const cleanRole = String(roleForm.role_name || '').trim().toUpperCase().replace(/\s+/g, '_');
    if (cleanRole.length < 2) {
      toast('Please select or enter a valid role name.', 'error');
      return;
    }
    try {
      const res = await api.post(`/users/${editUser.user_id}/assign-role`, {
        role_name: cleanRole,
        branch_scope: cleanRole === 'TENANT_ADMIN' ? 'ALL' : roleForm.branch_scope,
        branch_id: cleanRole === 'TENANT_ADMIN' || roleForm.branch_scope === 'ALL' ? null : roleForm.branch_id,
      });
      toast('Role assigned.');
      if (res?.data) setEditUser(res.data);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const createBranch = async (e) => {
    e.preventDefault();
    try {
      await api.post('/branches', branchForm);
      toast('Branch created.');
      setBranchOpen(false);
      load();
      refreshSession();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const toggleBranchStatus = async (b) => {
    const next = !b.is_active;
    const ok = await askConfirm({ title: `${next ? 'Activate' : 'Deactivate'} Branch?`, message: `Update status for ${b.branch_name}?`, confirmLabel: 'Update', danger: !next });
    if (!ok) return;
    try {
      await api.patch(`/branches/${b.branch_id}/status`, { is_active: next });
      toast('Branch status updated.');
      load();
      refreshSession();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const userCols = [
    { key: 'name', label: 'Name', cellClassName: 'whitespace-nowrap font-semibold text-[#0F1E36]' },
    { key: 'email', label: 'Email', cellClassName: 'whitespace-nowrap' },
    { key: 'phone', label: 'Phone', cellClassName: 'whitespace-nowrap tabular-nums', render: (r) => r.phone || '—' },
    { key: 'roles', label: 'Embedded Roles', render: (r) => (r.role_assignments_embedded || []).map((x) => x.role_name).join(', ') || '—' },
    { key: 'status', label: 'Status', render: (r) => <StatusText status={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="flex flex-nowrap items-center gap-1">
          <button
            type="button"
            onClick={() => openViewUser(r)}
            title="View user"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3 h-3" /> View
          </button>
          {can('users:update') && (
            <button
              type="button"
              onClick={() => openEditUser(r)}
              title="Edit user"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Pencil className="w-3 h-3" /> Edit
            </button>
          )}
          {can('users:update') && r.user_id !== user?.user_id && (
            <button
              type="button"
              onClick={() => toggleUserStatus(r)}
              title={r.status === 'ACTIVE' ? 'Deactivate user' : 'Activate user'}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                r.status === 'ACTIVE'
                  ? 'bg-white text-red-700 hover:bg-red-50 border-red-200'
                  : 'bg-[#174236] text-white hover:bg-[#1E5345] border-transparent'
              }`}
            >
              <Power className="w-3 h-3" /> {r.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
            </button>
          )}
        </div>
      ),
    },
  ];

  const branchCols = [
    { key: 'branch_id', label: 'Branch ID' },
    { key: 'branch_name', label: 'Branch Name' },
    { key: 'address', label: 'Address' },
    { key: 'GSTIN', label: 'GSTIN' },
    { key: 'is_active', label: 'Status', render: (r) => <StatusText value={r.is_active ? 'ACTIVE' : 'INACTIVE'} /> },
    { key: 'actions', label: 'Actions', render: (r) => can('branches:manage') ? <Button size="sm" variant="secondary" onClick={() => toggleBranchStatus(r)}>{r.is_active ? 'Deactivate' : 'Activate'}</Button> : null },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="User & Permissions"
        subtitle="Tenant users, backend-enforced embedded roles & permissions, and branch access."
        actions={
          <div className="flex gap-2">
            {tab !== 'roles' && <Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>}
            {tab === 'users' && can('users:create') && <Button variant="primary" size="sm" onClick={() => { setUserForm({ name: '', email: '', phone: '', address: '', password: '', role_name: 'STAFF', branch_id: branches[0]?.branch_id || '' }); setUserOpen(true); }}><Plus className="w-3.5 h-3.5" /> Add User</Button>}
            {tab === 'branches' && can('branches:manage') && <Button variant="primary" size="sm" onClick={() => { setBranchForm({ branch_name: '', address: '', GSTIN: '' }); setBranchOpen(true); }}><Plus className="w-3.5 h-3.5" /> Add Branch</Button>}
          </div>
        }
      />
      <SectionTabs active={tab} onChange={setTab} tabs={[{ id: 'users', label: 'Users' }, { id: 'roles', label: 'Roles and Permissions' }, { id: 'branches', label: 'Branch Access' }]} />

      {tab === 'users' && <LiveTable columns={userCols} rows={rows} loading={loading} error={error} onRefresh={load} />}
      {tab === 'branches' && <LiveTable columns={branchCols} rows={rows} loading={loading} error={error} onRefresh={load} />}

      {tab === 'roles' && (
        <div className="bg-white border border-[#E2E7EE] rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#0F1E36]">Your Assigned Roles</h3>
            <p className="text-xs text-slate-500 mt-0.5">Stored as embedded assignments inside USER and verified server-side on every API call.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(user?.role_assignments_embedded || []).map((r, idx) => (
                <span key={idx} className="px-2.5 py-1 rounded bg-[#EEF5F2] text-[#174236] border border-[#CFE2DA] text-xs font-medium">{r.role_name} · {r.branch_scope}{r.branch_id ? ` (${r.branch_id})` : ''}</span>
              ))}
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#0F1E36]">Accessible Branches ({branches.length})</h3>
            <div className="mt-2 flex flex-wrap gap-2">{branches.map((b) => <span key={b.branch_id} className="px-2.5 py-1 rounded bg-slate-100 text-slate-700 text-xs">{b.branch_name} ({b.branch_id})</span>)}</div>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#0F1E36]">Effective Permissions ({permissions.length})</h3>
            <div className="mt-2 flex flex-wrap gap-1.5 max-h-60 overflow-y-auto">{permissions.map((p) => <span key={p} className="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700">{p}</span>)}</div>
          </div>
        </div>
      )}

      <Modal open={userOpen} onClose={() => setUserOpen(false)} title="Create User" subtitle="Add a team member with contact details, role, and branch access.">
        <form onSubmit={createUser} className="space-y-3.5" autoComplete="off">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Name" required>
              <input className={inputClass} required placeholder="Full name" value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} />
            </Field>
            <Field label="Phone Number" hint="10 digits only">
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                pattern="[0-9]{10}"
                title="Enter a valid 10-digit phone number"
                placeholder="9876543210"
                className={inputClass}
                value={userForm.phone}
                onChange={(e) => setUserForm({ ...userForm, phone: sanitizePhone(e.target.value) })}
              />
            </Field>
          </div>
          <Field label="Email" required>
            <input type="email" autoComplete="off" placeholder="user@company.com" className={inputClass} required value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} />
          </Field>
          <Field label="Address">
            <textarea rows={2} placeholder="Street, city, state, PIN" className={inputClass} value={userForm.address} onChange={(e) => setUserForm({ ...userForm, address: e.target.value })} />
          </Field>
          <Field label="Password (min 8 chars)" required>
            <PasswordInput
              autoComplete="new-password"
              required
              minLength={8}
              placeholder="Enter password"
              value={userForm.password}
              onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
            />
          </Field>
          <Field label="Role" required hint="Choose from dropdown or type a custom role name">
            <input
              list="pf-system-roles"
              required
              placeholder="Select or type role (e.g. STAFF)"
              className={inputClass}
              value={userForm.role_name}
              onChange={(e) => setUserForm({ ...userForm, role_name: e.target.value.toUpperCase() })}
            />
            <datalist id="pf-system-roles">
              {SYSTEM_ROLES.map((r) => <option key={r} value={r} />)}
            </datalist>
          </Field>
          {String(userForm.role_name || '').trim().toUpperCase().replace(/\s+/g, '_') !== 'TENANT_ADMIN' && (
            <Field label="Branch" required>
              <select className={selectClass} required value={userForm.branch_id} onChange={(e) => setUserForm({ ...userForm, branch_id: e.target.value })}>
                {branches.map((b) => <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>)}
              </select>
            </Field>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setUserOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit">Create User</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(viewUser)} onClose={() => setViewUser(null)} title="User Details" subtitle={viewUser?.user_id || ''}>
        {viewUser && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4">
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-wider text-slate-400">Name</p>
                <p className="mt-0.5 text-[14.5px] font-bold text-[#0F1E36]">{viewUser.name || '—'}</p>
              </div>
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-wider text-slate-400">Status</p>
                <div className="mt-1"><StatusText status={viewUser.status} /></div>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[11.5px] font-bold uppercase tracking-wider text-slate-400">Email</p>
                <p className="mt-0.5 text-[14px] text-slate-700 whitespace-nowrap">{viewUser.email || '—'}</p>
              </div>
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-wider text-slate-400">Phone</p>
                <p className="mt-0.5 text-[14px] text-slate-700 tabular-nums whitespace-nowrap">{viewUser.phone || '—'}</p>
              </div>
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-wider text-slate-400">Address</p>
                <p className="mt-0.5 text-[14px] text-slate-700">{viewUser.address || '—'}</p>
              </div>
              <div className="sm:col-span-2 pt-2 border-t border-[#E2EAE6] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11.5px] font-bold uppercase tracking-wider text-slate-400">Password</p>
                  {can('users:update') && (
                    <button
                      type="button"
                      onClick={() => { const u = viewUser; setViewUser(null); setShowViewPassword(false); openEditUser(u); }}
                      className="text-[12px] font-semibold text-[#174236] hover:text-[#2F6F5E] underline cursor-pointer shrink-0"
                    >
                      Reset in Edit
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="text"
                    readOnly
                    value={
                      showViewPassword && sessionPasswords[viewUser.user_id]
                        ? sessionPasswords[viewUser.user_id]
                        : '••••••••••••'
                    }
                    aria-label="User password"
                    className={`${inputClass} pr-11 bg-white font-mono text-[13.5px]`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowViewPassword((v) => !v)}
                    aria-label={showViewPassword ? 'Hide password' : 'Show password'}
                    title={showViewPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-[#174236] hover:bg-[#EFF5F2] transition-colors cursor-pointer"
                  >
                    {showViewPassword ? <Eye className="w-4.5 h-4.5" /> : <EyeOff className="w-4.5 h-4.5" />}
                  </button>
                </div>
                {showViewPassword && !sessionPasswords[viewUser.user_id] && (
                  <p className="text-[12.5px] text-amber-700 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    The original password cannot be retrieved because it is stored as a one-way bcrypt hash. Use Reset in Edit to set a new password.
                  </p>
                )}
              </div>
            </div>

            <div>
              <p className="text-[13px] font-bold text-[#0F1E36] mb-2">Assigned Roles</p>
              {(viewUser.role_assignments_embedded || []).length === 0 ? (
                <p className="text-[13px] text-slate-500">No roles assigned.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {viewUser.role_assignments_embedded.map((ra, idx) => (
                    <span key={idx} className="px-3 py-1 rounded-lg bg-[#EEF5F2] text-[#174236] border border-[#CFE2DA] text-[12.5px] font-semibold">
                      {ra.role_name} · {ra.branch_scope}{ra.branch_id ? ` (${ra.branch_id})` : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              {can('users:update') && (
                <Button variant="secondary" type="button" onClick={() => { const u = viewUser; setViewUser(null); openEditUser(u); }}>
                  <Pencil className="w-3.5 h-3.5" /> Edit User
                </Button>
              )}
              <Button variant="primary" type="button" onClick={() => setViewUser(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(editUser)} onClose={() => setEditUser(null)} title={`Edit User — ${editUser?.name || ''}`} subtitle="Update profile details, reset password, or assign roles.">
        <form onSubmit={saveEditUser} className="space-y-3.5" autoComplete="off">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Name" required>
              <input className={inputClass} required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
            </Field>
            <Field label="Phone Number" hint="10 digits only">
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                pattern="[0-9]{10}"
                title="Enter a valid 10-digit phone number"
                placeholder="9876543210"
                className={inputClass}
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: sanitizePhone(e.target.value) })}
              />
            </Field>
          </div>
          <Field label="Email" required>
            <input type="email" autoComplete="off" className={inputClass} required value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
          </Field>
          <Field label="Address">
            <textarea rows={2} className={inputClass} value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} />
          </Field>
          <Field label="Change Password (optional)" hint="Leave blank to keep current password (min 8 chars)">
            <PasswordInput
              autoComplete="new-password"
              minLength={editForm.password ? 8 : undefined}
              placeholder="Enter new password"
              value={editForm.password}
              onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
            />
          </Field>

          {can('users:assign_role') && (
            <div className="pt-3 border-t border-[#E2EAE6] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13.5px] font-bold text-[#0F1E36] inline-flex items-center gap-1.5">
                  <ShieldPlus className="w-4 h-4 text-[#2F6F5E]" /> Assigned Roles
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(editUser?.role_assignments_embedded || []).length === 0 ? (
                  <span className="text-[12.5px] text-slate-400">No roles assigned yet.</span>
                ) : (
                  editUser.role_assignments_embedded.map((ra, idx) => (
                    <span key={idx} className="px-2.5 py-1 rounded-md bg-[#EEF5F2] text-[#174236] border border-[#CFE2DA] text-[12px] font-semibold">
                      {ra.role_name} · {ra.branch_scope}{ra.branch_id ? ` (${ra.branch_id})` : ''}
                    </span>
                  ))
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-[#F7FAF9] border border-[#DCE5E1] rounded-lg p-3">
                <Field label="Add / Assign Role">
                  <input
                    list="pf-system-roles-edit"
                    placeholder="Select or type role"
                    className={inputClass}
                    value={roleForm.role_name}
                    onChange={(e) => setRoleForm({ ...roleForm, role_name: e.target.value.toUpperCase() })}
                  />
                  <datalist id="pf-system-roles-edit">
                    {SYSTEM_ROLES.map((r) => <option key={r} value={r} />)}
                  </datalist>
                </Field>
                {String(roleForm.role_name || '').trim().toUpperCase().replace(/\s+/g, '_') !== 'TENANT_ADMIN' && (
                  <Field label="Branch Scope">
                    <select className={selectClass} value={roleForm.branch_scope} onChange={(e) => setRoleForm({ ...roleForm, branch_scope: e.target.value })}>
                      <option value="ASSIGNED">ASSIGNED</option>
                      <option value="ALL">ALL</option>
                    </select>
                  </Field>
                )}
                {String(roleForm.role_name || '').trim().toUpperCase().replace(/\s+/g, '_') !== 'TENANT_ADMIN' && roleForm.branch_scope === 'ASSIGNED' && (
                  <Field label="Branch" className="sm:col-span-2">
                    <select className={selectClass} value={roleForm.branch_id} onChange={(e) => setRoleForm({ ...roleForm, branch_id: e.target.value })}>
                      {branches.map((b) => <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>)}
                    </select>
                  </Field>
                )}
                <div className="sm:col-span-2 flex justify-end">
                  <Button variant="secondary" size="sm" type="button" onClick={assignRoleInline}>
                    <ShieldPlus className="w-3.5 h-3.5" /> Assign Role
                  </Button>
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setEditUser(null)}>Cancel</Button>
            <Button variant="primary" type="submit">Save Changes</Button>
          </div>
        </form>
      </Modal>

      <Modal open={branchOpen} onClose={() => setBranchOpen(false)} title="Create Branch">
        <form onSubmit={createBranch} className="space-y-3">
          <Field label="Branch Name" required><input className={inputClass} required value={branchForm.branch_name} onChange={(e) => setBranchForm({ ...branchForm, branch_name: e.target.value })} /></Field>
          <Field label="Address" required><input className={inputClass} required value={branchForm.address} onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })} /></Field>
          <Field label="GSTIN"><input className={inputClass} value={branchForm.GSTIN} onChange={(e) => setBranchForm({ ...branchForm, GSTIN: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setBranchOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Create Branch</Button></div>
        </form>
      </Modal>
    </div>
  );
}
