/**
 * @file Login screen authenticating against POST /api/v1/auth/login.
 */
import React, { useState } from 'react';
import { Lock, Mail, Building2, LogIn } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { BrandMark, Button, Field, inputClass } from '../ui/Primitives.jsx';

export function LoginPage() {
  const { login } = useAuth();
  const [form, setForm] = useState({ tenant_id: '', email: '', password: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login({
        tenant_id: form.tenant_id.trim(),
        email: form.email.trim(),
        password: form.password,
      });
    } catch (err) {
      setError(err.message || 'Login failed. Check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F4F6F8] p-4">
      <div className="w-full max-w-md bg-white border border-[#E2E7EE] rounded-xl shadow-sm p-8">
        <div className="flex items-center gap-3 mb-6">
          <BrandMark size={40} />
          <div>
            <h1 className="text-xl font-bold text-[#0F1E36] leading-tight">PaperFlow ERP</h1>
            <p className="text-xs text-slate-500">Paper Plate Manufacturing ERP</p>
          </div>
        </div>

        <h2 className="text-base font-semibold text-[#0F1E36] mb-1">Sign in to your account</h2>
        <p className="text-sm text-slate-500 mb-5">Enter your tenant ID, email, and password.</p>

        {error && (
          <div className="mb-4 rounded-md bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Tenant ID" required>
            <div className="relative">
              <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={form.tenant_id}
                onChange={(e) => setForm((f) => ({ ...f, tenant_id: e.target.value }))}
                placeholder="e.g. tnt01"
                className={`${inputClass} pl-9`}
              />
            </div>
          </Field>

          <Field label="Email" required>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="admin@company.com"
                className={`${inputClass} pl-9`}
              />
            </div>
          </Field>

          <Field label="Password" required>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="••••••••"
                className={`${inputClass} pl-9`}
              />
            </div>
          </Field>

          <Button type="submit" variant="primary" disabled={submitting} className="w-full justify-center">
            <LogIn className="w-4 h-4" />
            {submitting ? 'Signing in...' : 'Sign In'}
          </Button>
        </form>
      </div>
    </div>
  );
}
