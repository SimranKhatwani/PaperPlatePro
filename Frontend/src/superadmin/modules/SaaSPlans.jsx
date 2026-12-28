/**
 * @file Super Admin SaaS Plans (/sd/plans).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { platformApi } from '../superAdminApi.js';
import { useSuperAdmin } from '../SuperAdminContext.jsx';
import { formatINR } from '../../utils/calculations.js';

export function SaaSPlans() {
  const { toast } = useSuperAdmin();
  const [plans, setPlans] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ plan_name: '', branch_limit: 2, user_limit: 20, price: 1499, billing_cycle: 'MONTHLY' });

  const load = useCallback(async () => {
    try {
      const res = await platformApi.get('/plans');
      setPlans(res.data || []);
    } catch (err) {
      toast(err.message, 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await platformApi.post('/plans', form);
      toast('SaaS plan created.');
      setShowCreate(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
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

  return (
    <div className="space-y-4">
      <div className="flex justify-end gap-2">
        <button type="button" onClick={load} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg cursor-pointer"><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
        <button type="button" onClick={() => setShowCreate((v) => !v)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0B172A] text-white rounded-lg cursor-pointer"><Plus className="w-3.5 h-3.5 text-[#14B8A6]" /> New Plan</button>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
          <div><label className="block text-xs font-semibold mb-1">Plan Name</label><input required value={form.plan_name} onChange={(e) => setForm({ ...form, plan_name: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
          <div><label className="block text-xs font-semibold mb-1">Branch Limit</label><input type="number" min={1} required value={form.branch_limit} onChange={(e) => setForm({ ...form, branch_limit: Number(e.target.value) })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
          <div><label className="block text-xs font-semibold mb-1">User Limit</label><input type="number" min={1} required value={form.user_limit} onChange={(e) => setForm({ ...form, user_limit: Number(e.target.value) })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
          <div><label className="block text-xs font-semibold mb-1">Price (INR)</label><input type="number" min={0} required value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
          <div><label className="block text-xs font-semibold mb-1">Cycle</label><select value={form.billing_cycle} onChange={(e) => setForm({ ...form, billing_cycle: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"><option>MONTHLY</option><option>QUARTERLY</option><option>YEARLY</option></select></div>
          <button type="submit" className="px-4 py-2 text-xs font-semibold bg-[#14B8A6] text-white rounded-lg cursor-pointer">Save</button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {plans.map((p) => (
          <div key={p.plan_id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-[#0B172A]">{p.plan_name}</h3>
              <span className={`px-2 py-0.5 rounded text-xs font-semibold ${p.status === 'ACTIVE' ? 'bg-teal-50 text-teal-700' : 'bg-slate-100 text-slate-600'}`}>{p.status}</span>
            </div>
            <p className="text-2xl font-bold text-[#0D9488]">{formatINR(p.price)} <span className="text-xs font-normal text-slate-500">/ {p.billing_cycle}</span></p>
            <div className="text-xs text-slate-600 space-y-1">
              <p>Branch limit: <strong>{p.branch_limit}</strong></p>
              <p>User limit: <strong>{p.user_limit}</strong></p>
              <p>Active subscriptions: <strong>{p.active_subscriptions}</strong></p>
            </div>
            <button type="button" onClick={() => toggleStatus(p)} className="w-full py-1.5 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
              {p.status === 'ACTIVE' ? 'Deactivate Plan' : 'Activate Plan'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
