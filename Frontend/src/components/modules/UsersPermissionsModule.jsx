/**
 * @file Module 12: User & Permissions — User CRUD, embedded role assignment,
 * backend RBAC permissions view, and Branch CRUD/status.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  Power,
  ShieldPlus,
  Lock,
  Save,
  LayoutDashboard,
  Database,
  ShoppingCart,
  ShieldCheck,
  Boxes,
  FileSpreadsheet,
  CheckSquare,
  Factory,
  Truck,
  Undo2,
  Scale,
  BarChart3,
  Users as UsersIcon,
  Settings,
} from 'lucide-react';
import { api } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, CenteredLoader, Field, inputClass, Modal, PageHeader, PasswordInput, sanitizePhone, SectionTabs, selectClass, StatusText } from '../ui/Primitives.jsx';
import { extractItems, LiveTable } from '../ui/LiveTable.jsx';

const SYSTEM_ROLES = [
  'TENANT_ADMIN', 'BRANCH_MANAGER', 'PURCHASE_MANAGER', 'INVENTORY_MANAGER',
  'PRODUCTION_MANAGER', 'QC_MANAGER', 'SALES_MANAGER', 'ACCOUNTANT', 'DISPATCH_MANAGER', 'STAFF',
];

const MODULE_PERMISSION_MATRIX = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    desc: 'Operational KPIs, graphs & recent activity',
    icon: LayoutDashboard,
    read: ['dashboard:view'],
    edit: [],
  },
  {
    id: 'master-data',
    label: 'Master Data',
    desc: 'Customers, suppliers, raw materials & finished goods',
    icon: Database,
    read: ['customers:read', 'suppliers:read', 'raw_materials:read', 'finished_goods:read'],
    edit: [
      'customers:create', 'customers:update', 'customers:delete',
      'suppliers:create', 'suppliers:update', 'suppliers:delete',
      'raw_materials:create', 'raw_materials:update', 'raw_materials:delete',
      'finished_goods:create', 'finished_goods:update', 'finished_goods:delete',
    ],
  },
  {
    id: 'purchase',
    label: 'Purchase',
    desc: 'Purchase orders & goods receipt notes (GRN)',
    icon: ShoppingCart,
    read: ['purchase_orders:read', 'grn:read'],
    edit: [
      'purchase_orders:create', 'purchase_orders:update', 'purchase_orders:approve', 'purchase_orders:cancel',
      'grn:create', 'grn:update', 'grn:cancel',
    ],
  },
  {
    id: 'qc',
    label: 'Quality Control (QC)',
    desc: 'Inbound & outbound inspections and approvals',
    icon: ShieldCheck,
    read: ['qc:read'],
    edit: ['qc:inspect', 'qc:approve'],
  },
  {
    id: 'inventory',
    label: 'Inventory & Stock',
    desc: 'Stock ledger, transfers, locations & rolls',
    icon: Boxes,
    read: ['inventory:view', 'roll_traceability:view'],
    edit: ['inventory:transfer', 'inventory:adjust', 'inventory:locations_manage'],
  },
  {
    id: 'sales',
    label: 'Sales & Billing',
    desc: 'Sales orders, GST invoices & payments',
    icon: FileSpreadsheet,
    read: ['sales_orders:read', 'invoices:read', 'payments:read'],
    edit: [
      'sales_orders:create', 'sales_orders:update', 'sales_orders:approve', 'sales_orders:cancel',
      'invoices:create', 'invoices:update', 'invoices:post', 'invoices:cancel',
      'payments:create', 'payments:update', 'payments:cancel',
    ],
  },
  {
    id: 'approvals',
    label: 'Approvals',
    desc: 'Approve or reject incoming sales orders',
    icon: CheckSquare,
    read: ['sales_orders:read'],
    edit: ['sales_orders:approve', 'sales_orders:cancel'],
  },
  {
    id: 'production',
    label: 'Production',
    desc: 'Work orders, material issues, entries & packaging',
    icon: Factory,
    read: ['work_orders:read', 'material_issues:read', 'production:read', 'packaging:read'],
    edit: [
      'work_orders:create', 'work_orders:update', 'work_orders:cancel',
      'material_issues:create', 'material_issues:cancel',
      'production:create', 'production:update',
      'packaging:create', 'packaging:cancel',
    ],
  },
  {
    id: 'dispatch',
    label: 'Delivery & Dispatch',
    desc: 'Vehicle dispatches & delivery register',
    icon: Truck,
    read: ['dispatch:read', 'delivery:read'],
    edit: ['dispatch:create', 'dispatch:update', 'dispatch:cancel', 'delivery:create', 'delivery:update'],
  },
  {
    id: 'returns',
    label: 'Returns',
    desc: 'Sales & purchase returns with approvals',
    icon: Undo2,
    read: ['returns:read'],
    edit: ['returns:create', 'returns:update', 'returns:approve', 'returns:cancel'],
  },
  {
    id: 'financial-adjustments',
    label: 'Financial Adjustments',
    desc: 'Debit & credit adjustments for parties',
    icon: Scale,
    read: ['financial_adjustments:read'],
    edit: [
      'financial_adjustments:create', 'financial_adjustments:update',
      'financial_adjustments:approve', 'financial_adjustments:cancel',
    ],
  },
  {
    id: 'reports',
    label: 'Reports & Administration',
    desc: 'Financial, profitability & operational reports',
    icon: BarChart3,
    read: ['reports:view'],
    edit: [],
  },
  {
    id: 'users',
    label: 'User & Permissions',
    desc: 'Team accounts, roles & branch management',
    icon: UsersIcon,
    read: ['users:read'],
    edit: ['users:create', 'users:update', 'users:assign_role', 'branches:manage'],
  },
  {
    id: 'settings',
    label: 'Settings',
    desc: 'Business settings & system audit history',
    icon: Settings,
    read: ['audit_logs:view'],
    edit: ['settings:manage'],
  },
];

const getInitials = (name) => {
  if (!name) return 'U';
  const parts = String(name).trim().split(/\s+/);
  return parts.length >= 2
    ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    : parts[0].slice(0, 2).toUpperCase();
};

function ToggleSwitch({ checked, disabled, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6F5E]/40 ${
        disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
      } ${checked ? 'bg-[#1E5345]' : 'bg-slate-200 hover:bg-slate-300'}`}
    >
      <span
        className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform duration-150 ${
          checked ? 'translate-x-[22px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

export function UsersPermissionsModule() {
  const { user, branches, can, toast, askConfirm, refreshSession, sessionPasswords, rememberSessionPassword } = useAuth();
  const [tab, setTab] = useState('users');
  const [rows, setRows] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [draftPerms, setDraftPerms] = useState([]);
  const [savingPerms, setSavingPerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [userOpen, setUserOpen] = useState(false);
  const [userForm, setUserForm] = useState({ name: '', email: '', phone: '', address: '', password: '', role_name: 'STAFF', branch_id: '' });

  const [branchOpen, setBranchOpen] = useState(false);
  const [branchForm, setBranchForm] = useState({ branch_name: '', address: '', GSTIN: '', is_active: true });

  const [viewBranch, setViewBranch] = useState(null);
  const [editBranch, setEditBranch] = useState(null);
  const [editBranchForm, setEditBranchForm] = useState({ branch_name: '', address: '', GSTIN: '', is_active: true });

  const [viewUser, setViewUser] = useState(null);
  const [showViewPassword, setShowViewPassword] = useState(false);
  const [revealedPassword, setRevealedPassword] = useState(null);
  const [revealLoading, setRevealLoading] = useState(false);
  const [revealUnavailable, setRevealUnavailable] = useState(false);
  const [revealError, setRevealError] = useState('');
  const [editUser, setEditUser] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', email: '', phone: '', address: '', password: '' });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (tab === 'users') {
        const list = extractItems(await api.get('/users'));
        setRows(list);
        setAllUsers(list);
      } else if (tab === 'branches') {
        setRows(extractItems(await api.get('/branches')));
      } else if (tab === 'roles') {
        const list = extractItems(await api.get('/users'));
        setAllUsers(list);
        setSelectedUserId((prev) => (prev && list.some((u) => u.user_id === prev) ? prev : list[0]?.user_id || ''));
      }
    } catch (err) {
      setError(err.message);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    load();
  }, [tab, load]);

  const selectedPermUser = allUsers.find((u) => u.user_id === selectedUserId) || null;
  const selectedAssignment = selectedPermUser?.role_assignments_embedded?.[0] || null;
  const isSelectedTenantAdmin = (selectedPermUser?.role_assignments_embedded || []).some(
    (r) => r.role_name === 'TENANT_ADMIN'
  );

  useEffect(() => {
    if (!selectedPermUser) {
      setDraftPerms([]);
      return;
    }
    const existing = new Set();
    for (const ra of selectedPermUser.role_assignments_embedded || []) {
      for (const p of ra.assigned_permissions || []) existing.add(p);
    }
    setDraftPerms(Array.from(existing));
  }, [selectedPermUser]);

  const hasRead = (mod) =>
    isSelectedTenantAdmin || (mod.read.length > 0 && mod.read.every((p) => draftPerms.includes(p)));

  const hasEdit = (mod) =>
    isSelectedTenantAdmin || (mod.edit.length > 0 && mod.edit.every((p) => draftPerms.includes(p)));

  const toggleRead = (mod) => {
    if (isSelectedTenantAdmin) return;
    setDraftPerms((prev) => {
      const set = new Set(prev);
      const currentlyOn = mod.read.every((p) => set.has(p));
      if (currentlyOn) {
        mod.read.forEach((p) => set.delete(p));
        mod.edit.forEach((p) => set.delete(p));
      } else {
        mod.read.forEach((p) => set.add(p));
      }
      return Array.from(set);
    });
  };

  const toggleEdit = (mod) => {
    if (isSelectedTenantAdmin || mod.edit.length === 0) return;
    setDraftPerms((prev) => {
      const set = new Set(prev);
      const currentlyOn = mod.edit.every((p) => set.has(p));
      if (currentlyOn) {
        mod.edit.forEach((p) => set.delete(p));
      } else {
        mod.read.forEach((p) => set.add(p));
        mod.edit.forEach((p) => set.add(p));
      }
      return Array.from(set);
    });
  };

  const setAllPermissions = (enable) => {
    if (isSelectedTenantAdmin) return;
    if (!enable) {
      setDraftPerms([]);
      return;
    }
    const all = new Set();
    MODULE_PERMISSION_MATRIX.forEach((mod) => {
      mod.read.forEach((p) => all.add(p));
      mod.edit.forEach((p) => all.add(p));
    });
    setDraftPerms(Array.from(all));
  };

  const savePermissions = async () => {
    if (!selectedPermUser) return;
    if (isSelectedTenantAdmin) {
      toast('Tenant Admin always has full permissions.', 'info');
      return;
    }
    const targetRole = selectedAssignment?.role_name || 'STAFF';
    const targetScope = selectedAssignment?.branch_scope || 'ASSIGNED';
    const targetBranch = targetScope === 'ALL' ? null : (selectedAssignment?.branch_id || branches[0]?.branch_id || null);

    setSavingPerms(true);
    try {
      const res = await api.post(`/users/${selectedPermUser.user_id}/assign-role`, {
        role_name: targetRole,
        branch_scope: targetScope,
        branch_id: targetBranch,
        assigned_permissions: draftPerms,
      });
      if (res?.data) {
        setAllUsers((prev) => prev.map((u) => (u.user_id === res.data.user_id ? res.data : u)));
      }
      toast(`Saved ${draftPerms.length} permission codes (${MODULE_PERMISSION_MATRIX.filter((m) => hasRead(m) || hasEdit(m)).length} modules) for ${selectedPermUser.name}.`);
      if (selectedPermUser.user_id === user?.user_id) {
        refreshSession();
      }
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSavingPerms(false);
    }
  };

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
          branch_scope: cleanRole === 'TENANT_ADMIN' || userForm.branch_id === 'ALL' ? 'ALL' : 'ASSIGNED',
          branch_id: cleanRole === 'TENANT_ADMIN' || userForm.branch_id === 'ALL' ? null : userForm.branch_id,
          assigned_permissions: [],
        }],
      });
      const createdId = res?.data?.user_id;
      if (createdId && userForm.password) {
        rememberSessionPassword(createdId, userForm.password);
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
    setRevealedPassword(null);
    setRevealUnavailable(false);
    setRevealError('');
    setViewUser(u);
    try {
      const res = await api.get(`/users/${u.user_id}`);
      if (res?.data) setViewUser(res.data);
    } catch {
      // keep existing row snapshot
    }
  };

  const toggleViewPassword = async () => {
    if (!viewUser) return;
    if (showViewPassword) {
      setShowViewPassword(false);
      return;
    }
    setRevealError('');
    setRevealUnavailable(false);
    setRevealLoading(true);
    try {
      const res = await api.get(`/users/${viewUser.user_id}/reveal-password`);
      if (res?.data?.has_recoverable_password && res.data.password) {
        setRevealedPassword(res.data.password);
        setShowViewPassword(true);
      } else {
        setRevealedPassword(null);
        setRevealUnavailable(true);
        setShowViewPassword(true);
      }
    } catch (err) {
      setRevealError(err.message || 'Not authorized to view password.');
      setShowViewPassword(false);
    } finally {
      setRevealLoading(false);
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
        rememberSessionPassword(editUser.user_id, editForm.password);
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

  const deleteUser = async (u) => {
    const ok = await askConfirm({
      title: 'Delete User?',
      message: `Permanently delete "${u.name}" (${u.email})? This action cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/users/${u.user_id}`);
      toast(`User "${u.name}" deleted.`, 'info');
      if (selectedUserId === u.user_id) setSelectedUserId('');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const removeRoleInline = async (ra) => {
    if (!editUser) return;
    const ok = await askConfirm({
      title: 'Remove Role?',
      message: `Remove role "${ra.role_name}"${ra.branch_id ? ` (${ra.branch_id})` : ''} from ${editUser.name}?`,
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await api.delete(`/users/${editUser.user_id}/roles`, {
        body: {
          role_name: ra.role_name,
          branch_id: ra.branch_id || null,
          branch_scope: ra.branch_scope,
        },
      });
      toast('Role removed.', 'info');
      if (res?.data) setEditUser(res.data);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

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
        replace_all: true,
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

  const openViewBranch = async (b) => {
    setViewBranch(b);
    try {
      const res = await api.get(`/branches/${b.branch_id}`);
      if (res?.data) setViewBranch(res.data);
    } catch {
      // keep existing row snapshot
    }
  };

  const openEditBranch = (b) => {
    setEditBranch(b);
    setEditBranchForm({
      branch_name: b.branch_name || '',
      address: b.address || '',
      GSTIN: b.GSTIN || '',
      is_active: b.is_active !== undefined ? Boolean(b.is_active) : true,
    });
  };

  const saveEditBranch = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/branches/${editBranch.branch_id}`, {
        branch_name: editBranchForm.branch_name.trim(),
        address: editBranchForm.address.trim(),
        GSTIN: editBranchForm.GSTIN.trim().toUpperCase(),
        is_active: Boolean(editBranchForm.is_active),
      });
      toast('Branch updated.');
      setEditBranch(null);
      load();
      refreshSession();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const deleteBranch = async (b) => {
    const ok = await askConfirm({
      title: 'Delete Branch?',
      message: `Permanently delete "${b.branch_name}"? This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/branches/${b.branch_id}`);
      toast('Branch deleted.');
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
              className={`inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                r.status === 'ACTIVE'
                  ? 'bg-white text-amber-700 hover:bg-amber-50 border-amber-200'
                  : 'bg-[#174236] text-white hover:bg-[#1E5345] border-transparent'
              }`}
            >
              <Power className="w-3 h-3" /> {r.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
            </button>
          )}
          {can('users:update') && r.user_id !== user?.user_id && !(r.role_assignments_embedded || []).some((x) => x.role_name === 'TENANT_ADMIN') && (
            <button
              type="button"
              onClick={() => deleteUser(r)}
              title="Delete user"
              className="inline-flex items-center gap-1 h-[28px] px-2.5 py-1 text-[12px] font-semibold leading-none rounded-md bg-white text-red-600 hover:bg-red-50 border border-red-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3 h-3" /> Delete
            </button>
          )}
        </div>
      ),
    },
  ];

  const branchCols = [
    { key: 'branch_name', label: 'Branch Name', cellClassName: 'whitespace-nowrap font-semibold text-[#0F1E36]' },
    { key: 'address', label: 'Address' },
    { key: 'GSTIN', label: 'GSTIN', cellClassName: 'whitespace-nowrap' },
    { key: 'is_active', label: 'Status', render: (r) => <StatusText status={r.is_active ? 'ACTIVE' : 'INACTIVE'} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (r) => (
        <div className="flex flex-nowrap items-center gap-1">
          <button
            type="button"
            onClick={() => openViewBranch(r)}
            title="View branch"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3 h-3" /> View
          </button>
          {can('branches:manage') && (
            <>
              <button
                type="button"
                onClick={() => openEditBranch(r)}
                title="Edit branch"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Pencil className="w-3 h-3" /> Edit
              </button>
              <button
                type="button"
                onClick={() => deleteBranch(r)}
                title="Delete branch"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold rounded-md bg-white text-red-700 hover:bg-red-50 border border-red-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" /> Delete
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="User & Permissions"
        subtitle="Tenant users, backend-enforced embedded roles & permissions, and branch access."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</Button>
            {tab === 'users' && can('users:create') && <Button variant="primary" size="sm" onClick={() => { setUserForm({ name: '', email: '', phone: '', address: '', password: '', role_name: 'STAFF', branch_id: branches[0]?.branch_id || '' }); setUserOpen(true); }}><Plus className="w-3.5 h-3.5" /> Add User</Button>}
            {tab === 'branches' && can('branches:manage') && <Button variant="primary" size="sm" onClick={() => { setBranchForm({ branch_name: '', address: '', GSTIN: '', is_active: true }); setBranchOpen(true); }}><Plus className="w-3.5 h-3.5" /> Add Branch</Button>}
          </div>
        }
      />
      <SectionTabs active={tab} onChange={setTab} tabs={[{ id: 'users', label: 'Users' }, { id: 'roles', label: 'Roles and Permissions' }, { id: 'branches', label: 'Branch Access' }]} />

      {tab === 'users' && <LiveTable columns={userCols} rows={rows} loading={loading} error={error} onRefresh={load} />}
      {tab === 'branches' && <LiveTable columns={branchCols} rows={rows} loading={loading} error={error} onRefresh={load} />}

      {tab === 'roles' && (
        <div className="space-y-5">
          {/* Users Strip on Top */}
          <div className="bg-white border border-[#DCE5E1] rounded-xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,30,54,0.03)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3.5">
              <div>
                <h3 className="text-[16px] font-bold text-[#0F1E36]">Select User</h3>
                <p className="text-[13px] text-slate-500">Pick a user below to manage their module Read &amp; Edit access.</p>
              </div>
              <span className="text-[12.5px] font-semibold text-[#1E5345] bg-[#EAF4EF] border border-[#CFE2DA] px-2.5 py-1 rounded-full self-start sm:self-auto">
                {allUsers.length} {allUsers.length === 1 ? 'User' : 'Users'}
              </span>
            </div>

            {allUsers.length === 0 ? (
              loading ? (
                <CenteredLoader label="Loading..." minHeight="min-h-[140px]" />
              ) : (
                <p className="text-[13.5px] text-slate-500 py-4">No users found.</p>
              )
            ) : (
              <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                {allUsers.map((u) => {
                  const selected = u.user_id === selectedUserId;
                  const roleLabel = (u.role_assignments_embedded || []).map((r) => r.role_name).join(', ') || 'STAFF';
                  return (
                    <button
                      key={u.user_id}
                      type="button"
                      onClick={() => setSelectedUserId(u.user_id)}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer shrink-0 min-w-[215px] ${
                        selected
                          ? 'bg-gradient-to-r from-[#174236] to-[#2F6F5E] text-white border-transparent shadow-[0_6px_16px_-8px_rgba(23,66,54,0.55)]'
                          : 'bg-[#F8FBFA] text-[#0F1E36] border-[#DCE5E1] hover:border-[#8DBAA8] hover:bg-white'
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center text-[12.5px] font-bold shrink-0 ${
                          selected ? 'bg-white/20 text-white' : 'bg-[#E6F1EC] text-[#174236]'
                        }`}
                      >
                        {getInitials(u.name)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14px] font-bold truncate leading-tight">{u.name}</p>
                        <p className={`text-[11.5px] truncate mt-0.5 ${selected ? 'text-[#CCF2E4]' : 'text-slate-500'}`}>
                          {roleLabel}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Modules Permission Matrix Below */}
          {selectedPermUser && (
            <div className="bg-white border border-[#DCE5E1] rounded-xl shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E6ECE9] flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[#FAFDFB]">
                <div className="min-w-0">
                  <h3 className="text-[16.5px] font-bold text-[#0F1E36] flex flex-wrap items-center gap-2">
                    <span>Module Permissions — {selectedPermUser.name}</span>
                    {isSelectedTenantAdmin && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#EAF5F0] text-[#17523F] border border-[#C6E2D6] text-[11.5px] font-bold">
                        <Lock className="w-3 h-3" /> Full Admin Access
                      </span>
                    )}
                  </h3>
                  <p className="text-[13px] text-slate-500 mt-0.5 truncate">
                    {selectedPermUser.email} · {MODULE_PERMISSION_MATRIX.filter((m) => hasRead(m) || hasEdit(m)).length} of {MODULE_PERMISSION_MATRIX.length} modules enabled ({draftPerms.length} backend action permissions)
                  </p>
                </div>

                {can('users:assign_role') && !isSelectedTenantAdmin && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button variant="secondary" size="sm" onClick={() => setAllPermissions(true)}>
                      Turn All On
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setAllPermissions(false)}>
                      Turn All Off
                    </Button>
                    <Button variant="accent" size="sm" onClick={savePermissions} disabled={savingPerms}>
                      <Save className="w-3.5 h-3.5" />
                      {savingPerms ? 'Saving...' : 'Save Permissions'}
                    </Button>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto no-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1]">
                      <th className="px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-slate-500">Module</th>
                      <th className="px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-slate-500 text-center w-[150px]">Read</th>
                      <th className="px-5 py-3 text-[12px] font-bold uppercase tracking-wider text-slate-500 text-center w-[150px]">Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF2F0]">
                    {MODULE_PERMISSION_MATRIX.map((mod) => {
                      const ModIcon = mod.icon;
                      const readOn = hasRead(mod);
                      const editOn = hasEdit(mod);
                      const readDisabled = isSelectedTenantAdmin || !can('users:assign_role');
                      const editDisabled = isSelectedTenantAdmin || !can('users:assign_role') || mod.edit.length === 0;
                      return (
                        <tr key={mod.id} className="hover:bg-[#F8FBFA] transition-colors">
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-lg bg-[#EFF6F3] text-[#1E5345] border border-[#DCE8E2] flex items-center justify-center shrink-0">
                                <ModIcon className="w-4.5 h-4.5" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-[14.5px] font-bold text-[#0F1E36]">{mod.label}</p>
                                <p className="text-[12.5px] text-slate-500">{mod.desc}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex flex-col items-center gap-1">
                              <ToggleSwitch
                                checked={readOn}
                                disabled={readDisabled}
                                onChange={() => toggleRead(mod)}
                                label={`Toggle read permission for ${mod.label}`}
                              />
                              <span className={`text-[11px] font-bold uppercase tracking-wide ${readOn ? 'text-[#1E5345]' : 'text-slate-400'}`}>
                                {readOn ? `ON (${mod.read.length})` : 'OFF'}
                              </span>
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            {mod.edit.length === 0 ? (
                              <span className="block text-center text-[12px] text-slate-400 font-medium">View only</span>
                            ) : (
                              <div className="flex flex-col items-center gap-1">
                                <ToggleSwitch
                                  checked={editOn}
                                  disabled={editDisabled}
                                  onChange={() => toggleEdit(mod)}
                                  label={`Toggle edit permission for ${mod.label}`}
                                />
                                <span className={`text-[11px] font-bold uppercase tracking-wide ${editOn ? 'text-[#1E5345]' : 'text-slate-400'}`}>
                                  {editOn ? `ON (${mod.edit.length})` : 'OFF'}
                                </span>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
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
                <option value="ALL">All Branches</option>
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
                      revealLoading
                        ? 'Loading...'
                        : showViewPassword && revealedPassword
                          ? revealedPassword
                          : '••••••••••••'
                    }
                    aria-label="User password"
                    className={`${inputClass} pr-11 bg-white font-mono text-[13.5px]`}
                  />
                  <button
                    type="button"
                    disabled={revealLoading}
                    onClick={toggleViewPassword}
                    aria-label={showViewPassword ? 'Hide password' : 'Show password'}
                    title={showViewPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-[#174236] hover:bg-[#EFF5F2] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {revealLoading ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : showViewPassword ? (
                      <Eye className="w-4.5 h-4.5" />
                    ) : (
                      <EyeOff className="w-4.5 h-4.5" />
                    )}
                  </button>
                </div>
                {revealError && (
                  <p className="text-[12.5px] text-red-600 font-medium">{revealError}</p>
                )}
                {showViewPassword && revealUnavailable && !revealError && (
                  <p className="text-[12.5px] text-amber-700 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    No recoverable credential exists for this older account yet. Use Reset in Edit once to set a new password.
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
                    <span key={idx} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#EEF5F2] text-[#174236] border border-[#CFE2DA] text-[12px] font-semibold">
                      {ra.role_name} · {ra.branch_scope}{ra.branch_id ? ` (${ra.branch_id})` : ''}
                      {can('users:assign_role') && (
                        <button
                          type="button"
                          onClick={() => removeRoleInline(ra)}
                          title="Remove role"
                          className="ml-0.5 text-red-500 hover:text-red-700 font-bold leading-none cursor-pointer"
                        >
                          ×
                        </button>
                      )}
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
        <form onSubmit={createBranch} className="space-y-3.5">
          <Field label="Branch Name" required><input className={inputClass} required value={branchForm.branch_name} onChange={(e) => setBranchForm({ ...branchForm, branch_name: e.target.value })} /></Field>
          <Field label="Address" required><textarea rows={2} className={inputClass} required value={branchForm.address} onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })} /></Field>
          <Field label="GSTIN"><input className={inputClass} value={branchForm.GSTIN} onChange={(e) => setBranchForm({ ...branchForm, GSTIN: e.target.value.toUpperCase() })} /></Field>
          <Field label="Status">
            <select
              className={selectClass}
              value={branchForm.is_active ? 'ACTIVE' : 'INACTIVE'}
              onChange={(e) => setBranchForm({ ...branchForm, is_active: e.target.value === 'ACTIVE' })}
            >
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
          </Field>
          <div className="flex justify-end gap-2 pt-2"><Button variant="secondary" type="button" onClick={() => setBranchOpen(false)}>Cancel</Button><Button variant="primary" type="submit">Create Branch</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(viewBranch)} onClose={() => setViewBranch(null)} title="Branch Details" subtitle={viewBranch?.branch_id || ''}>
        {viewBranch && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-[#F7FAF9] border border-[#DCE5E1] rounded-xl p-4">
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-wider text-slate-400">Branch Name</p>
                <p className="mt-0.5 text-[14.5px] font-bold text-[#0F1E36]">{viewBranch.branch_name || '—'}</p>
              </div>
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-wider text-slate-400">Status</p>
                <div className="mt-1"><StatusText status={viewBranch.is_active ? 'ACTIVE' : 'INACTIVE'} /></div>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[11.5px] font-bold uppercase tracking-wider text-slate-400">Address</p>
                <p className="mt-0.5 text-[14px] text-slate-700">{viewBranch.address || '—'}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[11.5px] font-bold uppercase tracking-wider text-slate-400">GSTIN</p>
                <p className="mt-0.5 text-[14px] font-mono text-slate-700">{viewBranch.GSTIN || '—'}</p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              {can('branches:manage') && (
                <>
                  <Button variant="secondary" type="button" onClick={() => { const b = viewBranch; setViewBranch(null); toggleBranchStatus(b); }}>
                    <Power className="w-3.5 h-3.5" /> {viewBranch.is_active ? 'Deactivate' : 'Activate'}
                  </Button>
                  <Button variant="secondary" type="button" onClick={() => { const b = viewBranch; setViewBranch(null); openEditBranch(b); }}>
                    <Pencil className="w-3.5 h-3.5" /> Edit Branch
                  </Button>
                </>
              )}
              <Button variant="primary" type="button" onClick={() => setViewBranch(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(editBranch)} onClose={() => setEditBranch(null)} title={`Edit Branch — ${editBranch?.branch_name || ''}`}>
        <form onSubmit={saveEditBranch} className="space-y-3.5">
          <Field label="Branch Name" required>
            <input className={inputClass} required value={editBranchForm.branch_name} onChange={(e) => setEditBranchForm({ ...editBranchForm, branch_name: e.target.value })} />
          </Field>
          <Field label="Address" required>
            <textarea rows={2} className={inputClass} required value={editBranchForm.address} onChange={(e) => setEditBranchForm({ ...editBranchForm, address: e.target.value })} />
          </Field>
          <Field label="GSTIN">
            <input className={inputClass} value={editBranchForm.GSTIN} onChange={(e) => setEditBranchForm({ ...editBranchForm, GSTIN: e.target.value.toUpperCase() })} />
          </Field>
          <Field label="Status">
            <select
              className={selectClass}
              value={editBranchForm.is_active ? 'ACTIVE' : 'INACTIVE'}
              onChange={(e) => setEditBranchForm({ ...editBranchForm, is_active: e.target.value === 'ACTIVE' })}
            >
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setEditBranch(null)}>Cancel</Button>
            <Button variant="primary" type="submit">Save Changes</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
