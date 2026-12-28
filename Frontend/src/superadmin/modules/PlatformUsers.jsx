/**
 * @file Super Admin Platform Users (/sd/users). Never exposes passwords or hashes.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Eye, EyeOff } from 'lucide-react';
import { platformApi } from '../superAdminApi.js';
import { useSuperAdmin } from '../SuperAdminContext.jsx';
import { formatDate } from '../../utils/calculations.js';

export function PlatformUsers() {
  const { admin, toast } = useSuperAdmin();
  const [users, setUsers] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '' });

  const load = useCallback(async () => {
    try {
      const res = await platformApi.get('/users');
      setUsers(res.data || []);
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
      await platformApi.post('/users', form);
      toast('Platform user created.');
      setForm({ name: '', email: '', password: '' });
      setShowCreate(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const toggleStatus = async (u) => {
    const next = u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await platformApi.patch(`/users/${u.super_admin_id}/status`, { status: next });
      toast(`Status updated to ${next}.`);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end gap-2">
        <button type="button" onClick={load} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg cursor-pointer"><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
        <button type="button" onClick={() => setShowCreate((v) => !v)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0B172A] text-white rounded-lg cursor-pointer"><Plus className="w-3.5 h-3.5 text-[#14B8A6]" /> Add Platform Admin</button>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div><label className="block text-xs font-semibold mb-1">Name</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
          <div><label className="block text-xs font-semibold mb-1">Email</label><input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
          <div>
            <label className="block text-xs font-semibold mb-1">Password (min 10)</label>
            <div className="relative">
              <input type={showPass ? 'text' : 'password'} minLength={10} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full px-3 py-1.5 pr-9 text-sm border border-slate-300 rounded-lg" />
              <button type="button" onClick={() => setShowPass((v) => !v)} aria-label={showPass ? 'Hide password' : 'Show password'} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer">
                {showPass ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <button type="submit" className="px-4 py-2 text-xs font-semibold bg-[#14B8A6] text-white rounded-lg cursor-pointer">Create</button>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="text-left px-4 py-3">ID</th>
              <th className="text-left px-4 py-3">Name</th>
              <th className="text-left px-4 py-3">Email</th>
              <th className="text-left px-4 py-3">Last Login</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-left px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.super_admin_id}>
                <td className="px-4 py-3 font-mono text-xs">{u.super_admin_id}</td>
                <td className="px-4 py-3 font-semibold">{u.name}</td>
                <td className="px-4 py-3 text-xs text-slate-600">{u.email}</td>
                <td className="px-4 py-3 text-xs text-slate-500">{u.last_login_at ? formatDate(u.last_login_at) : 'Never'}</td>
                <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded text-xs font-semibold ${u.status === 'ACTIVE' ? 'bg-teal-50 text-teal-700' : 'bg-slate-100 text-slate-600'}`}>{u.status}</span></td>
                <td className="px-4 py-3">
                  {u.super_admin_id !== admin?.super_admin_id && (
                    <button type="button" onClick={() => toggleStatus(u)} className="px-2 py-1 text-xs rounded border border-slate-300 cursor-pointer">
                      {u.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
