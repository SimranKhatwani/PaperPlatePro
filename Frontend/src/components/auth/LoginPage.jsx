/**
 * @file Redesigned Tenant/Admin Login Page for PaperFlow ERP.
 * Preserves the existing POST /api/v1/auth/login flow (tenant_id, email, password).
 */
import React, { useState } from 'react';
import {
  ArrowRight,
  Boxes,
  Building2,
  Eye,
  EyeOff,
  Factory,
  Loader2,
  Lock,
  Mail,
  ReceiptIndianRupee,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { BrandMark } from '../ui/Primitives.jsx';
import { AuthSplitLayout } from './AuthSplitLayout.jsx';

const TENANT_FEATURES = [
  {
    icon: Boxes,
    title: 'Smart Inventory Management',
    description: 'Track raw materials, finished goods, roll traceability and stock movements.',
  },
  {
    icon: Factory,
    title: 'Production & Quality Control',
    description: 'Manage work orders, material consumption, production and QC operations.',
  },
  {
    icon: ReceiptIndianRupee,
    title: 'Business & Financial Management',
    description: 'Control purchases, sales, GST invoices, payments and outstanding balances.',
  },
];

export function LoginPage() {
  const { login } = useAuth();
  const [form, setForm] = useState({ tenant_id: '', email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const tenantId = form.tenant_id.trim();
    const email = form.email.trim();
    if (!tenantId || !email || !form.password) {
      setError('Please enter your tenant code, email address, and password.');
      return;
    }

    setSubmitting(true);
    try {
      await login({ tenant_id: tenantId, email, password: form.password });
    } catch (err) {
      setError(err.message || 'Invalid credentials. Please verify and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputBase =
    'w-full h-12 rounded-lg border border-[#D4DCE6] bg-[#F8FAFC] text-[15px] text-[#0F1E36] placeholder:text-slate-400 transition-colors focus:bg-white focus:border-[#2F6F5E] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/20';

  return (
    <AuthSplitLayout
      brandIcon={<BrandMark size={34} />}
      brandName="PaperFlow ERP"
      brandLabel="Manufacturing Workspace"
      panelBadge="Paper Plate Manufacturing ERP"
      headline="Smarter Manufacturing. Better Business Control."
      description="Manage your complete paper plate manufacturing business through one connected platform — from raw material procurement and quality control to production, inventory, sales and dispatch."
      features={TENANT_FEATURES}
      footerLeft="Connected Manufacturing · Multi-Branch ERP"
      footerRight=""
    >
      <div>
        <h2 className="text-[26px] font-bold tracking-tight text-[#0F1E36]">Welcome Back</h2>
        <p className="text-[15px] text-slate-500 mt-1.5">Sign in to your manufacturing workspace.</p>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          <div>
            <label htmlFor="tenant-code" className="block text-[13px] font-semibold text-slate-700 mb-1.5">
              Tenant Code <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="tenant-code"
                type="text"
                autoComplete="organization"
                required
                value={form.tenant_id}
                onChange={(e) => setForm((f) => ({ ...f, tenant_id: e.target.value }))}
                placeholder="Enter your tenant code"
                className={`${inputBase} pl-10 pr-3.5`}
              />
            </div>
          </div>

          <div>
            <label htmlFor="tenant-email" className="block text-[13px] font-semibold text-slate-700 mb-1.5">
              Email Address <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="tenant-email"
                type="email"
                autoComplete="email"
                required
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="you@company.com"
                className={`${inputBase} pl-10 pr-3.5`}
              />
            </div>
          </div>

          <div>
            <label htmlFor="tenant-password" className="block text-[13px] font-semibold text-slate-700 mb-1.5">
              Password <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="tenant-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Enter your password"
                className={`${inputBase} pl-10 pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 focus:outline-none focus:text-[#0D9488] cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-12 mt-2 inline-flex items-center justify-center gap-2 rounded-lg bg-[#2F6F5E] hover:bg-[#255A4C] active:bg-[#1E4B3F] text-white text-[15px] font-semibold shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/35 focus:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Signing In...
              </>
            ) : (
              <>
                Sign In
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </AuthSplitLayout>
  );
}
