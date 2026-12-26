import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Lock, Check, RotateCcw } from 'lucide-react';
import { useErp } from '../../context/ErpContext.jsx';
import { ERP_MODULES, PERMISSION_ACTIONS, buildFullPermissions } from '../../data/seedData.js';
import { Button, Field, inputClass, Modal, selectClass } from '../ui/Primitives.jsx';

function clonePermissions(perms = {}) {
  const copy = {};
  ERP_MODULES.forEach((m) => {
    const src = perms[m.id] || {};
    copy[m.id] = {
      view: Boolean(src.view),
      create: Boolean(src.create),
      edit: Boolean(src.edit),
      delete: Boolean(src.delete),
      export: Boolean(src.export),
    };
  });
  return copy;
}

function buildEmptyPermissions() {
  const copy = {};
  ERP_MODULES.forEach((m) => {
    copy[m.id] = { view: false, create: false, edit: false, delete: false, export: false };
  });
  return copy;
}

function buildViewOnlyPermissions() {
  const copy = {};
  ERP_MODULES.forEach((m) => {
    copy[m.id] = { view: true, create: false, edit: false, delete: false, export: false };
  });
  return copy;
}

function countEnabledModules(perms = {}) {
  return ERP_MODULES.filter((m) => Boolean(perms[m.id]?.view)).length;
}

function permissionsEqual(a = {}, b = {}) {
  return ERP_MODULES.every((m) =>
    PERMISSION_ACTIONS.every((act) => Boolean(a[m.id]?.[act.id]) === Boolean(b[m.id]?.[act.id]))
  );
}

export function RolesPermissionsPanel() {
  const { db, saveRole, deleteRole, askConfirm, can, activeRoleObj } = useErp();
  const roles = db.roles || [];

  const canCreate = can('reports', 'create');
  const canEdit = can('reports', 'edit');
  const canDelete = can('reports', 'delete');

  const [selectedRoleId, setSelectedRoleId] = useState(roles[0]?.id || null);
  const [draftPerms, setDraftPerms] = useState(() =>
    roles[0] ? clonePermissions(roles[0].permissions) : buildEmptyPermissions()
  );

  // Add / Edit Role Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRoleId, setEditingRoleId] = useState(null);
  const [roleForm, setRoleForm] = useState({ name: '', description: '', copyFromId: '' });

  // Keep selected role valid if roles change (e.g. delete or reset demo data)
  useEffect(() => {
    if (!roles.length) return;
    if (!selectedRoleId || !roles.some((r) => r.id === selectedRoleId)) {
      setSelectedRoleId(roles[0].id);
    }
  }, [roles, selectedRoleId]);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) || roles[0] || null,
    [roles, selectedRoleId]
  );

  // Sync draft matrix whenever the selected role changes or updates from storage
  useEffect(() => {
    if (selectedRole) {
      setDraftPerms(
        selectedRole.isSystem || selectedRole.name === 'Admin'
          ? buildFullPermissions()
          : clonePermissions(selectedRole.permissions)
      );
    }
  }, [selectedRole]);

  const userCountsByRole = useMemo(() => {
    const map = {};
    (db.users || []).forEach((u) => {
      map[u.role] = (map[u.role] || 0) + 1;
    });
    return map;
  }, [db.users]);

  const isSystemRole = Boolean(selectedRole?.isSystem || selectedRole?.name === 'Admin');
  const canModifyMatrix = canEdit && !isSystemRole && Boolean(selectedRole);
  const hasChanges = selectedRole && !isSystemRole && !permissionsEqual(draftPerms, selectedRole.permissions);

  const togglePermission = (moduleId, actionId) => {
    if (!canModifyMatrix) return;
    setDraftPerms((prev) => {
      const nextRow = { ...(prev[moduleId] || {}) };
      const nextVal = !nextRow[actionId];
      nextRow[actionId] = nextVal;

      // Keep View consistent with action permissions
      if (actionId === 'view' && !nextVal) {
        nextRow.create = false;
        nextRow.edit = false;
        nextRow.delete = false;
        nextRow.export = false;
      } else if (actionId !== 'view' && nextVal) {
        nextRow.view = true;
      }

      return { ...prev, [moduleId]: nextRow };
    });
  };

  const setRowMode = (moduleId, mode) => {
    if (!canModifyMatrix) return;
    setDraftPerms((prev) => ({
      ...prev,
      [moduleId]:
        mode === 'full'
          ? { view: true, create: true, edit: true, delete: true, export: true }
          : mode === 'view'
          ? { view: true, create: false, edit: false, delete: false, export: false }
          : { view: false, create: false, edit: false, delete: false, export: false },
    }));
  };

  const toggleColumn = (actionId) => {
    if (!canModifyMatrix) return;
    const allChecked = ERP_MODULES.every((m) => Boolean(draftPerms[m.id]?.[actionId]));
    const nextVal = !allChecked;
    setDraftPerms((prev) => {
      const next = clonePermissions(prev);
      ERP_MODULES.forEach((m) => {
        next[m.id][actionId] = nextVal;
        if (actionId === 'view' && !nextVal) {
          next[m.id].create = false;
          next[m.id].edit = false;
          next[m.id].delete = false;
          next[m.id].export = false;
        } else if (actionId !== 'view' && nextVal) {
          next[m.id].view = true;
        }
      });
      return next;
    });
  };

  const handleSaveMatrix = () => {
    if (!selectedRole || !canModifyMatrix) return;
    saveRole({
      id: selectedRole.id,
      name: selectedRole.name,
      description: selectedRole.description,
      permissions: draftPerms,
    });
  };

  const handleDiscardMatrix = () => {
    if (!selectedRole) return;
    setDraftPerms(clonePermissions(selectedRole.permissions));
  };

  const openNewRoleModal = () => {
    setEditingRoleId(null);
    setRoleForm({ name: '', description: '', copyFromId: roles[1]?.id || '' });
    setModalOpen(true);
  };

  const openEditRoleModal = (role) => {
    setEditingRoleId(role.id);
    setRoleForm({ name: role.name, description: role.description || '', copyFromId: '' });
    setModalOpen(true);
  };

  const handleSubmitRoleModal = (e) => {
    e.preventDefault();
    if (editingRoleId) {
      const existing = roles.find((r) => r.id === editingRoleId);
      const saved = saveRole({
        id: editingRoleId,
        name: roleForm.name,
        description: roleForm.description,
        permissions: existing?.permissions,
      });
      if (saved) setModalOpen(false);
    } else {
      const template = roleForm.copyFromId ? roles.find((r) => r.id === roleForm.copyFromId) : null;
      const saved = saveRole({
        name: roleForm.name,
        description: roleForm.description,
        permissions: template ? clonePermissions(template.permissions) : buildViewOnlyPermissions(),
      });
      if (saved) {
        setSelectedRoleId(saved.id);
        setModalOpen(false);
      }
    }
  };

  const handleDeleteRole = async (role) => {
    const count = userCountsByRole[role.name] || 0;
    if (count > 0) {
      deleteRole(role.id);
      return;
    }
    const ok = await askConfirm({
      title: `Delete Role "${role.name}"?`,
      message: 'This custom role and its permission matrix will be permanently removed.',
      confirmLabel: 'Delete Role',
      danger: true,
    });
    if (ok) {
      const deleted = deleteRole(role.id);
      if (deleted && selectedRoleId === role.id) {
        setSelectedRoleId(roles.find((r) => r.id !== role.id)?.id || null);
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Role Directory */}
        <section className="xl:col-span-4 bg-white border border-[#E2E7EE] rounded-lg overflow-hidden">
          <div className="px-4 py-3.5 border-b border-[#E2E7EE] flex items-center justify-between gap-2 bg-[#FAFBFD]">
            <div>
              <h3 className="text-[15px] font-bold text-[#0F1E36]">Roles</h3>
              <p className="text-[12.5px] text-slate-500">
                {roles.length} configured &middot; Select to configure access
              </p>
            </div>
            {canCreate && (
              <Button variant="primary" size="sm" onClick={openNewRoleModal}>
                <Plus className="w-3.5 h-3.5" /> New Role
              </Button>
            )}
          </div>

          <div className="divide-y divide-[#EEF2F6]">
            {roles.map((role) => {
              const active = selectedRole?.id === role.id;
              const isSys = Boolean(role.isSystem || role.name === 'Admin');
              const assigned = userCountsByRole[role.name] || 0;
              const modCount = isSys ? ERP_MODULES.length : countEnabledModules(role.permissions);

              return (
                <div
                  key={role.id}
                  onClick={() => setSelectedRoleId(role.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedRoleId(role.id);
                    }
                  }}
                  className={`p-4 transition-colors cursor-pointer ${
                    active ? 'bg-[#EEF5F2]' : 'bg-white hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`text-[14.5px] font-semibold truncate ${active ? 'text-[#174236]' : 'text-[#0F1E36]'}`}>
                          {role.name}
                        </span>
                        {isSys && (
                          <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#2F6F5E] shrink-0">
                            <Lock className="w-3 h-3" /> System
                          </span>
                        )}
                      </div>
                      {role.description && (
                        <p className="text-[12.5px] text-slate-500 mt-1 line-clamp-2 leading-snug">
                          {role.description}
                        </p>
                      )}
                      <p className="text-[12px] text-slate-500 mt-2 tabular-nums">
                        {assigned} {assigned === 1 ? 'user' : 'users'} &middot; {modCount}/{ERP_MODULES.length} modules
                      </p>
                    </div>

                    {!isSys && (canEdit || canDelete) && (
                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditRoleModal(role)}
                            className="p-1.5 rounded text-slate-400 hover:text-[#0F1E36] hover:bg-slate-200/60 cursor-pointer"
                            title="Edit role name & description"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRole(role)}
                            className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Delete custom role"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Permission Matrix */}
        <section className="xl:col-span-8 bg-white border border-[#E2E7EE] rounded-lg overflow-hidden">
          {!selectedRole ? (
            <div className="p-8 text-center text-slate-500">Select a role to view permissions.</div>
          ) : (
            <>
              <div className="px-5 py-4 border-b border-[#E2E7EE] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FAFBFD]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h3 className="text-[16px] font-bold text-[#0F1E36]">{selectedRole.name}</h3>
                    {activeRoleObj?.id === selectedRole.id && (
                      <span className="text-[12px] font-medium text-[#2F6F5E]">
                        Current active role
                      </span>
                    )}
                  </div>
                  <p className="text-[13px] text-slate-500 mt-0.5">
                    {selectedRole.description || 'Configure module-level access permissions for this role.'}
                  </p>
                </div>

                {canModifyMatrix && (
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <Button variant="secondary" size="sm" onClick={() => setDraftPerms(buildFullPermissions())}>
                      Full Access
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setDraftPerms(buildViewOnlyPermissions())}>
                      View Only
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setDraftPerms(buildEmptyPermissions())}>
                      Clear All
                    </Button>
                  </div>
                )}
              </div>

              {isSystemRole && (
                <div className="px-5 py-2.5 bg-[#F2F7F5] border-b border-[#DCE9E3] text-[13px] text-[#1E4E41] flex items-center gap-2">
                  <Lock className="w-4 h-4 shrink-0 text-[#2F6F5E]" />
                  <span>System administrator always retains full access to all 8 modules to prevent lockouts.</span>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E7EE] bg-[#F8FAFC] text-[12.5px] font-semibold text-slate-600">
                      <th className="py-3 px-4">ERP Module</th>
                      {PERMISSION_ACTIONS.map((act) => (
                        <th key={act.id} className="py-3 px-3 text-center w-[78px]">
                          <button
                            type="button"
                            disabled={!canModifyMatrix}
                            onClick={() => toggleColumn(act.id)}
                            title={canModifyMatrix ? `Toggle ${act.label} for all modules` : undefined}
                            className={`font-semibold ${
                              canModifyMatrix ? 'hover:text-[#0F1E36] cursor-pointer' : 'cursor-default'
                            }`}
                          >
                            {act.label}
                          </button>
                        </th>
                      ))}
                      {canModifyMatrix && (
                        <th className="py-3 px-4 text-right whitespace-nowrap">Quick Set</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {ERP_MODULES.map((mod) => {
                      const row = draftPerms[mod.id] || {};
                      return (
                        <tr key={mod.id} className="hover:bg-[#FAFBFD]">
                          <td className="py-3 px-4 min-w-[210px]">
                            <p className="text-[14px] font-semibold text-[#0F1E36]">{mod.label}</p>
                            <p className="text-[12.5px] text-slate-500">{mod.description}</p>
                          </td>
                          {PERMISSION_ACTIONS.map((act) => {
                            const checked = isSystemRole ? true : Boolean(row[act.id]);
                            return (
                              <td key={act.id} className="py-3 px-3 text-center">
                                <label className="inline-flex items-center justify-center">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={!canModifyMatrix}
                                    onChange={() => togglePermission(mod.id, act.id)}
                                    aria-label={`${mod.label} ${act.label}`}
                                    className="w-4 h-4 rounded border-slate-300 text-[#2F6F5E] accent-[#2F6F5E] focus:ring-[#2F6F5E]/30 disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
                                  />
                                </label>
                              </td>
                            );
                          })}
                          {canModifyMatrix && (
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2 text-[12.5px]">
                                <button
                                  type="button"
                                  onClick={() => setRowMode(mod.id, 'full')}
                                  className="text-[#2F6F5E] hover:underline font-medium cursor-pointer"
                                >
                                  Full
                                </button>
                                <span className="text-slate-300">&middot;</span>
                                <button
                                  type="button"
                                  onClick={() => setRowMode(mod.id, 'view')}
                                  className="text-slate-600 hover:text-[#0F1E36] hover:underline font-medium cursor-pointer"
                                >
                                  View
                                </button>
                                <span className="text-slate-300">&middot;</span>
                                <button
                                  type="button"
                                  onClick={() => setRowMode(mod.id, 'none')}
                                  className="text-slate-400 hover:text-red-600 hover:underline font-medium cursor-pointer"
                                >
                                  None
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {canModifyMatrix && (
                <div className="px-5 py-3.5 border-t border-[#E2E7EE] bg-[#FAFBFD] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className={`text-[13px] ${hasChanges ? 'text-amber-700 font-medium' : 'text-slate-500'}`}>
                    {hasChanges
                      ? 'You have unsaved permission changes for this role.'
                      : 'All permission changes are saved. Switch users in the top bar to test access.'}
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button variant="secondary" size="sm" disabled={!hasChanges} onClick={handleDiscardMatrix}>
                      <RotateCcw className="w-3.5 h-3.5" /> Discard
                    </Button>
                    <Button variant="accent" size="sm" disabled={!hasChanges} onClick={handleSaveMatrix}>
                      <Check className="w-3.5 h-3.5" /> Save Permissions
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Add / Edit Role Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingRoleId ? 'Edit Role Details' : 'Create Custom Role'}
        width="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="accent" type="submit" form="role-details-form">
              {editingRoleId ? 'Update Role' : 'Create Role'}
            </Button>
          </>
        }
      >
        <form id="role-details-form" onSubmit={handleSubmitRoleModal} className="space-y-3.5">
          <Field label="Role Name" required>
            <input
              className={inputClass}
              placeholder="e.g. Dispatch Coordinator"
              value={roleForm.name}
              onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
            />
          </Field>
          <Field label="Description">
            <textarea
              rows={3}
              className={inputClass}
              placeholder="Summarize what this role handles in the factory or office."
              value={roleForm.description}
              onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
            />
          </Field>
          {!editingRoleId && (
            <Field label="Copy Initial Permissions From">
              <select
                className={selectClass}
                value={roleForm.copyFromId}
                onChange={(e) => setRoleForm({ ...roleForm, copyFromId: e.target.value })}
              >
                <option value="">View-only across all modules</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </form>
      </Modal>
    </div>
  );
}
