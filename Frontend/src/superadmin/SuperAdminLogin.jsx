/**
 * @file Redesigned Platform Super Admin Login Page (/sd).
 * Preserves the isolated POST /api/v1/platform/auth/login flow.
 * Never accepts tenant credentials and never exposes demo credentials or registration.
 */
import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  CreditCard,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useSuperAdmin } from './SuperAdminContext.jsx';
import { AuthSplitLayout } from '../components/auth/AuthSplitLayout.jsx';

const PLATFORM_FEATURES = [
  {
    icon: Building2,
    title: 'Tenant Management',
    description: 'Onboard businesses, manage tenant accounts and monitor platform adoption.',
  },
  {
    icon: CreditCard,
    title: 'Plans & Subscription Management',
    description: 'Control SaaS plans, subscription lifecycles and account quotas.',
  },
  {
    icon: ShieldCheck,
    title: 'Platform Security & Audit',
    description: 'Monitor platform activities, access controls and administrative history.',
  },
];

export function SuperAdminLogin({ onSuccess }) {
  const { login } = useSuperAdmin();
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const email = form.email.trim();
    if (!email || !form.password) {
      setError('Please enter your platform administrator email and password.');
      return;
    }

    setSubmitting(true);
    try {
      await login({ email, password: form.password });
      onSuccess?.();
    } catch (err) {
      setError(err.message || 'Authentication failed. Unauthorized access denied.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputBase =
    'w-full h-12 rounded-lg border border-[#D4DCE6] bg-[#F8FAFC] text-[15px] text-[#0F1E36] placeholder:text-slate-400 transition-colors focus:bg-white focus:border-[#2F6F5E] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/20';

  return (
    <AuthSplitLayout
      brandIcon={<ShieldCheck className="w-6 h-6" />}
      brandName="PaperFlow ERP"
      brandLabel="Platform Control Center"
      panelBadge="Restricted SaaS Governance Console"
      headline="One Platform. Complete Business Governance."
      description="Manage your manufacturing ERP SaaS ecosystem with centralized tenant administration, subscription governance and platform-wide visibility."
      features={PLATFORM_FEATURES}
      footerLeft="Platform Scope Only · Tenant Accounts Denied"
      footerRight="PLATFORM_SUPER_ADMIN"
    >
      <div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide bg-[#EEF5F2] text-[#174236] border border-[#CFE2DA] mb-3.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#2F6F5E]" />
          SECURE PLATFORM ACCESS
        </span>

        <h2 className="text-[26px] font-bold tracking-tight text-[#0F1E36]">Platform Admin Sign In</h2>
        <p className="text-[15px] text-slate-500 mt-1.5 leading-relaxed">
          Authenticate using your authorized platform administrator credentials.
        </p>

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
            <label htmlFor="sa-email" className="block text-[13px] font-semibold text-slate-700 mb-1.5">
              Super Admin Email <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="sa-email"
                type="email"
                autoComplete="email"
                required
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="admin@platform.example"
                className={`${inputBase} pl-10 pr-3.5`}
              />
            </div>
          </div>

          <div>
            <label htmlFor="sa-password" className="block text-[13px] font-semibold text-slate-700 mb-1.5">
              Password <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="sa-password"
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
            className="w-full h-12 mt-2 inline-flex items-center justify-center gap-2 rounded-lg bg-[#174236] hover:bg-[#1E5143] active:bg-[#102D25] text-white text-[15px] font-semibold shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/35 focus:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Authenticating...
              </>
            ) : (
              <>
                Sign In to Platform
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </AuthSplitLayout>
  );
}
