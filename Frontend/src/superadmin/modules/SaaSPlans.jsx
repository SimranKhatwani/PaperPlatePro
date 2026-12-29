/**
 * @file Super Admin SaaS Plans (/sd/plans).
 * Card grid with Edit, Activate/Deactivate, and Delete actions plus Create & Edit modals.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Layers,
  CheckCircle2,
  XCircle,
  Pencil,
  Trash2,
} from 'lucide-react';
import { platformApi } from '../superAdminApi.js';
import { useSuperAdmin } from '../SuperAdminContext.jsx';
import { Button, Field, Modal, inputClass, selectClass } from '../../components/ui/Primitives.jsx';
import { formatINR } from '../../utils/calculations.js';

const DEFAULT_CREATE_FORM = {
  plan_name: '',
  price: 4999,
  billing_cycle: 'MONTHLY',
  status: 'ACTIVE',
  branch_limit: 5,
  user_limit: 25,
  featuresText: 'master_data, purchase, inventory, production, qc, sales, dispatch, reports',
  description: '',
};

const parseFeatures = (text) =>
  String(text || '')
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean);

function StatusPill({ status }) {
  const active = String(status || '').toUpperCase() === 'ACTIVE';
  if (active) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#EAF6F0] text-[#17523F] border border-[#C0E1D2] text-[12px] font-semibold whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5" /> Active
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[12px] font-semibold whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5" /> Inactive
    </span>
  );
}

export function SaaSPlans() {
  const { toast } = useSuperAdmin();
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(DEFAULT_CREATE_FORM);
  const [savingCreate, setSavingCreate] = useState(false);

  const [editPlan, setEditPlan] = useState(null);
  const [editForm, setEditForm] = useState(DEFAULT_CREATE_FORM);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await platformApi.get('/plans');
      setPlans(res.data || []);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setCreateForm(DEFAULT_CREATE_FORM);
    setCreateOpen(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSavingCreate(true);
    try {
      await platformApi.post('/plans', {
        plan_name: createForm.plan_name.trim(),
        price: Number(createForm.price),
        billing_cycle: createForm.billing_cycle,
        status: createForm.status,
        branch_limit: Number(createForm.branch_limit),
        user_limit: Number(createForm.user_limit),
        features: parseFeatures(createForm.featuresText),
        description: createForm.description.trim(),
      });
      toast('SaaS plan created.');
      setCreateOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSavingCreate(false);
    }
  };

  const openEdit = (p) => {
    setEditPlan(p);
    setEditForm({
      plan_name: p.plan_name || '',
      price: p.price ?? 0,
      billing_cycle: p.billing_cycle || 'MONTHLY',
      status: p.status || 'ACTIVE',
      branch_limit: p.branch_limit ?? 1,
      user_limit: p.user_limit ?? 5,
      featuresText: Array.isArray(p.features) ? p.features.join(', ') : '',
      description: p.description || '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editPlan) return;
    setSavingEdit(true);
    try {
      await platformApi.put(`/plans/${editPlan.plan_id}`, {
        plan_name: editForm.plan_name.trim(),
        price: Number(editForm.price),
        billing_cycle: editForm.billing_cycle,
        status: editForm.status,
        branch_limit: Number(editForm.branch_limit),
        user_limit: Number(editForm.user_limit),
        features: parseFeatures(editForm.featuresText),
        description: editForm.description.trim(),
      });
      toast('SaaS plan updated.');
      setEditPlan(null);
      load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const toggleStatus = async (p) => {
    const next = p.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await platformApi.patch(`/plans/${p.plan_id}/status`, { status: next });
      toast(`Plan status updated to ${next}.`);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await platformApi.delete(`/plans/${deleteTarget.plan_id}`);
      toast(`Deleted plan "${deleteTarget.plan_name}".`);
      setDeleteTarget(null);
      setEditPlan(null);
      load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5 animate-pf-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-[24px] font-extrabold text-[#0F1E36] tracking-tight">SaaS Plans &amp; Quotas</h2>
          <p className="text-[14px] text-slate-500 mt-0.5">
            Configure subscription tiers, branch &amp; user quotas, pricing, and enabled ERP features.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Button variant="accent" size="md" onClick={openCreate}>
            <Plus className="w-4 h-4" /> Create SaaS Plan
          </Button>
        </div>
      </div>

      {/* Plans Card Grid */}
      {plans.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#DCE5E1] p-12 text-center">
          <Layers className="w-9 h-9 text-slate-300 mx-auto mb-2" />
          <p className="text-[15px] font-bold text-[#0F1E36]">
            {loading ? 'Loading SaaS plans...' : 'No SaaS plans created yet'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {plans.map((p) => (
            <div
              key={p.plan_id}
              className="bg-white rounded-xl border border-[#DCE5E1] p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,30,54,0.03)] hover:shadow-[0_10px_24px_-14px_rgba(23,66,54,0.18)] hover:border-[#9CC3B1] transition-all flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                {/* Title & Status */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-[18px] font-extrabold text-[#0F1E36] flex items-center gap-2 truncate">
                      <Layers className="w-4.5 h-4.5 text-[#2F6F5E] shrink-0" />
                      <span className="truncate">{p.plan_name}</span>
                    </h3>
                    {p.description && (
                      <p className="text-[13px] text-slate-500 mt-1 leading-snug">{p.description}</p>
                    )}
                  </div>
                  <StatusPill status={p.status} />
                </div>

                {/* Price */}
                <p className="text-[26px] font-extrabold text-[#0F1E36] tabular-nums tracking-tight pt-1">
                  {formatINR(p.price)}{' '}
                  <span className="text-[13px] font-medium text-slate-500">
                    / {String(p.billing_cycle || 'monthly').toLowerCase()}
                  </span>
                </p>

                {/* Quotas */}
                <div className="space-y-1.5 text-[13.5px] text-slate-700">
                  <p className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#2F6F5E] shrink-0" />
                    Branch Quota: <strong className="text-[#0F1E36] tabular-nums">{p.branch_limit}</strong>
                  </p>
                  <p className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#2F6F5E] shrink-0" />
                    User Quota: <strong className="text-[#0F1E36] tabular-nums">{p.user_limit}</strong>
                  </p>
                </div>

                {/* Feature Chips */}
                {Array.isArray(p.features) && p.features.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {p.features.map((feat) => (
                      <span
                        key={feat}
                        className="px-2 py-0.5 rounded-md bg-[#F2F7F5] text-[#1E5345] border border-[#DCE8E2] text-[11.5px] font-semibold"
                      >
                        {feat}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Card Action Footer */}
              <div className="flex items-center gap-2 pt-3 border-t border-[#EDF2F0]">
                <button
                  type="button"
                  onClick={() => openEdit(p)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[13px] font-semibold rounded-lg bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 text-[#2F6F5E]" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => toggleStatus(p)}
                  className="inline-flex items-center justify-center px-3.5 py-2 text-[13px] font-semibold rounded-lg bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {p.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(p)}
                  title="Delete plan"
                  aria-label={`Delete ${p.plan_name}`}
                  className="inline-flex items-center justify-center p-2 rounded-lg bg-white text-red-600 hover:bg-red-50 border border-red-200 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Global SaaS Plan Modal (Image 3 style) */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Global SaaS Plan"
        width="max-w-xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Plan Name" required>
              <input
                className={inputClass}
                required
                placeholder="e.g. Growth"
                value={createForm.plan_name}
                onChange={(e) => setCreateForm({ ...createForm, plan_name: e.target.value })}
              />
            </Field>
            <Field label="Price (INR)" required>
              <input
                type="number"
                min={0}
                required
                className={inputClass}
                value={createForm.price}
                onChange={(e) => setCreateForm({ ...createForm, price: e.target.value })}
              />
            </Field>
            <Field label="Billing Cycle">
              <select
                className={selectClass}
                value={createForm.billing_cycle}
                onChange={(e) => setCreateForm({ ...createForm, billing_cycle: e.target.value })}
              >
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="YEARLY">Yearly</option>
              </select>
            </Field>
            <Field label="Status">
              <select
                className={selectClass}
                value={createForm.status}
                onChange={(e) => setCreateForm({ ...createForm, status: e.target.value })}
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </Field>
            <Field label="Branch Limit" required>
              <input
                type="number"
                min={1}
                required
                className={inputClass}
                value={createForm.branch_limit}
                onChange={(e) => setCreateForm({ ...createForm, branch_limit: e.target.value })}
              />
            </Field>
            <Field label="User Limit" required>
              <input
                type="number"
                min={1}
                required
                className={inputClass}
                value={createForm.user_limit}
                onChange={(e) => setCreateForm({ ...createForm, user_limit: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Enabled Features (comma-separated)">
            <input
              className={inputClass}
              value={createForm.featuresText}
              onChange={(e) => setCreateForm({ ...createForm, featuresText: e.target.value })}
            />
          </Field>
          <Field label="Description">
            <input
              className={inputClass}
              placeholder="Short summary of this plan"
              value={createForm.description}
              onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
            />
          </Field>
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E6ECE9]">
            <Button variant="secondary" type="button" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button variant="accent" type="submit" disabled={savingCreate}>
              {savingCreate ? 'Saving...' : 'Save Plan'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit SaaS Plan Modal (Image 2 style) */}
      <Modal
        open={Boolean(editPlan)}
        onClose={() => setEditPlan(null)}
        title={`Edit SaaS Plan: ${editPlan?.plan_name || ''}`}
        width="max-w-xl"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Plan Name" required>
              <input
                className={inputClass}
                required
                value={editForm.plan_name}
                onChange={(e) => setEditForm({ ...editForm, plan_name: e.target.value })}
              />
            </Field>
            <Field label="Price (INR)" required>
              <input
                type="number"
                min={0}
                required
                className={inputClass}
                value={editForm.price}
                onChange={(e) => setEditForm({ ...editForm, price: e.target.value })}
              />
            </Field>
            <Field label="Billing Cycle">
              <select
                className={selectClass}
                value={editForm.billing_cycle}
                onChange={(e) => setEditForm({ ...editForm, billing_cycle: e.target.value })}
              >
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="YEARLY">Yearly</option>
              </select>
            </Field>
            <Field label="Status">
              <select
                className={selectClass}
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </Field>
            <Field label="Branch Limit" required>
              <input
                type="number"
                min={1}
                required
                className={inputClass}
                value={editForm.branch_limit}
                onChange={(e) => setEditForm({ ...editForm, branch_limit: e.target.value })}
              />
            </Field>
            <Field label="User Limit" required>
              <input
                type="number"
                min={1}
                required
                className={inputClass}
                value={editForm.user_limit}
                onChange={(e) => setEditForm({ ...editForm, user_limit: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Enabled Features (comma-separated)">
            <input
              className={inputClass}
              value={editForm.featuresText}
              onChange={(e) => setEditForm({ ...editForm, featuresText: e.target.value })}
            />
          </Field>
          <Field label="Description">
            <input
              className={inputClass}
              placeholder="Short summary of this plan"
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            />
          </Field>
          <div className="flex items-center justify-between gap-2.5 pt-3 border-t border-[#E6ECE9]">
            <Button
              variant="dangerOutline"
              type="button"
              onClick={() => setDeleteTarget(editPlan)}
            >
              <Trash2 className="w-4 h-4" /> Delete Plan
            </Button>
            <div className="flex items-center gap-2.5">
              <Button variant="secondary" type="button" onClick={() => setEditPlan(null)}>
                Cancel
              </Button>
              <Button variant="accent" type="submit" disabled={savingEdit}>
                {savingEdit ? 'Saving...' : 'Save Plan'}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete SaaS Plan"
        width="max-w-md"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-[14px] text-slate-600 leading-relaxed">
              Permanently delete <strong className="text-[#0F1E36]">{deleteTarget.plan_name}</strong>? Plans with active subscriptions cannot be deleted.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button variant="secondary" type="button" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button variant="danger" type="button" onClick={confirmDelete} disabled={deleting}>
                {deleting ? 'Deleting...' : 'Delete Plan'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
