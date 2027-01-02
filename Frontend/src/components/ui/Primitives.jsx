import React, { useState } from 'react';
import { X, AlertTriangle, CheckCircle2, Info, XCircle, Eye, EyeOff, Loader2 } from 'lucide-react';

// Centered spinner loader used across tables & modules while fetching data
export function CenteredLoader({ label = 'Loading...', minHeight = 'min-h-[220px]' }) {
  return (
    <div className={`w-full ${minHeight} flex flex-col items-center justify-center gap-3 py-10`}>
      <Loader2 className="w-7 h-7 animate-spin text-[#174236]" />
      <p className="text-[13.5px] font-semibold text-slate-600">{label}</p>
    </div>
  );
}

// Primary Brand Emblem SVG (used in sidebar, login, landing & invoice preview)
export function BrandMark({ size = 32 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="pfBrandGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#174236" />
          <stop offset="100%" stopColor="#2F6F5E" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="10" fill="url(#pfBrandGrad)" />
      <ellipse cx="20" cy="15.2" rx="10.8" ry="4" stroke="#FFFFFF" strokeWidth="2.1" />
      <path d="M9.5 21.4C12.2 24.3 15.8 25.6 20 25.6C24.2 25.6 27.8 24.3 30.5 21.4" stroke="#9FE0C9" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M11 26.8C13.4 29.1 16.5 30.2 20 30.2C23.5 30.2 26.6 29.1 29 26.8" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

// Clean button component with enlarged readable typography
export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}) {
  const variants = {
    primary: 'bg-[#174236] text-white hover:bg-[#1E5345] border border-transparent shadow-xs',
    accent: 'bg-gradient-to-r from-[#1E5143] to-[#2F6F5E] text-white hover:from-[#174236] hover:to-[#25594B] border border-transparent shadow-xs',
    secondary: 'bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] shadow-2xs',
    ghost: 'bg-transparent text-slate-600 hover:text-[#0F1E36] hover:bg-[#EDF3F0] border border-transparent',
    danger: 'bg-red-600 text-white hover:bg-red-700 border border-transparent shadow-xs',
    dangerOutline: 'bg-white text-red-700 hover:bg-red-50 border border-red-200',
  };
  const sizes = {
    sm: 'px-3.5 py-2 text-[13.5px] gap-1.5',
    md: 'px-4.5 py-2.5 text-[14.5px] gap-2',
    lg: 'px-5.5 py-3 text-[15.5px] gap-2',
  };
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center font-semibold rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6F5E]/40 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

// Soft pill semantic status badge
export function StatusText({ status }) {
  const key = String(status || '').toLowerCase();
  let cls = 'bg-slate-100 text-slate-600 border-slate-200/80';
  if (['paid', 'approved', 'completed', 'packed', 'active', 'confirmed', 'issued', 'processed', 'invoiced', 'posted', 'delivered'].includes(key)) {
    cls = 'bg-[#EAF5F0] text-[#17523F] border-[#C6E2D6]';
  } else if (['partially paid', 'partially_returned', 'partially returned', 'qc pending', 'in progress', 'in_progress', 'planned', 'warning', 'low stock', 'low', 'pending', 'draft', 'open', 'dispatched'].includes(key)) {
    cls = 'bg-amber-50 text-amber-800 border-amber-200/80';
  } else if (['unpaid', 'cancelled', 'overdue', 'critical', 'damaged', 'rejected', 'returned', 'inactive', 'out of stock', 'out'].includes(key)) {
    cls = 'bg-red-50 text-red-700 border-red-200/80';
  }
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[12.5px] font-semibold border whitespace-nowrap ${cls}`}>
      {status || '—'}
    </span>
  );
}

// Section tab strip
export function SectionTabs({ tabs, active, onChange, wrap = false }) {
  return (
    <div
      className={`flex items-center border-b border-[#DCE5E1] print-hide ${
        wrap
          ? 'flex-wrap gap-x-1 gap-y-0.5'
          : 'gap-1.5 overflow-x-auto no-scrollbar pb-0'
      }`}
    >
      {tabs.map((tab) => {
        const isActive = active === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`${wrap ? 'px-3 py-2.5 text-[13px]' : 'px-4 py-3 text-[14.5px]'} whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              isActive
                ? 'border-[#1E5345] text-[#174236] font-bold'
                : 'border-transparent text-slate-500 font-medium hover:text-[#0F1E36] hover:border-slate-300'
            }`}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={`ml-2 px-1.5 py-0.5 rounded-md text-[12px] font-semibold tabular-nums ${
                  isActive ? 'bg-[#E6F2EC] text-[#17523F]' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// Premium KPI card with optional icon badge, tone accent, and hover elevation
export function KpiCard({ label, value, subtext, tone = 'default', icon: Icon, badge, onClick }) {
  const valueColors = {
    default: 'text-[#0F1E36]',
    accent: 'text-[#17523F]',
    warning: 'text-amber-700',
    danger: 'text-red-700',
    info: 'text-[#1D4E89]',
  };
  const iconBoxColors = {
    default: 'bg-[#F0F5F3] text-[#1E5345] border-[#DCE8E2]',
    accent: 'bg-[#E5F3ED] text-[#17523F] border-[#C1E0D2]',
    warning: 'bg-amber-50 text-amber-700 border-amber-200/80',
    danger: 'bg-red-50 text-red-600 border-red-200/80',
    info: 'bg-sky-50 text-sky-700 border-sky-200/80',
  };
  const accentBars = {
    default: 'bg-[#2F6F5E]/30',
    accent: 'bg-[#2F6F5E]',
    warning: 'bg-amber-500',
    danger: 'bg-red-500',
    info: 'bg-sky-500',
  };

  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`group relative text-left w-full bg-white border border-[#DCE5E1] rounded-xl p-3.5 sm:p-5 shadow-[0_1px_2px_rgba(15,30,54,0.03)] overflow-hidden transition-all duration-200 ${
        onClick
          ? 'hover:border-[#9EC4B4] hover:shadow-[0_10px_24px_-12px_rgba(23,66,54,0.18)] hover:-translate-y-0.5 cursor-pointer'
          : ''
      }`}
    >
      <span className={`absolute top-0 left-0 right-0 h-[3px] ${accentBars[tone] || accentBars.default} opacity-70 group-hover:opacity-100 transition-opacity`} />

      <div className="flex items-start justify-between gap-3">
        <p className="text-[13.5px] font-semibold text-slate-500 leading-snug pt-0.5">{label}</p>
        {Icon && (
          <div className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${iconBoxColors[tone] || iconBoxColors.default}`}>
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>

      <p className={`mt-2 sm:mt-2.5 text-[22px] sm:text-[28px] leading-tight font-extrabold tabular-nums tracking-tight ${valueColors[tone] || valueColors.default}`}>
        {value}
      </p>

      {(subtext || badge) && (
        <div className="mt-2.5 flex items-center justify-between gap-2 min-w-0">
          {subtext ? (
            <p className="text-[13px] font-medium text-slate-500 truncate">{subtext}</p>
          ) : (
            <span />
          )}
          {badge && (
            <span className="text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-[#F1F5F3] text-[#1E5345] border border-[#DCE7E2] whitespace-nowrap shrink-0">
              {badge}
            </span>
          )}
        </div>
      )}
    </Tag>
  );
}

// Page header inside main viewport
export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-4 sm:mb-6 print-hide">
      <div className="min-w-0">
        <h1 className="text-[21px] sm:text-[26px] lg:text-[28px] font-extrabold text-[#0F1E36] tracking-tight leading-tight">
          {title}
        </h1>
        {subtitle && <p className="text-[13.5px] sm:text-[15px] text-slate-500 mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap shrink-0">{actions}</div>}
    </div>
  );
}

// Reusable accessible Modal dialog
export function Modal({ open, onClose, title, subtitle, width = 'max-w-2xl', children, footer }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-[#0F1E36]/45 backdrop-blur-[2px] print-hide">
      <div
        className={`w-full ${width} max-h-[92vh] bg-white rounded-xl border border-[#DCE5E1] shadow-2xl flex flex-col animate-pf-in`}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#DCE5E1] shrink-0">
          <div className="min-w-0">
            <h2 className="text-[16.5px] sm:text-[19px] font-bold text-[#0F1E36] truncate">{title}</h2>
            {subtitle && <p className="text-[12.5px] sm:text-[13.5px] text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-4 sm:px-6 py-4 sm:py-5 overflow-y-auto flex-1 min-h-0">{children}</div>
        {footer && (
          <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-[#DCE5E1] bg-[#F7FAF9] rounded-b-xl flex flex-wrap items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

// Form field wrapper
export function Field({ label, required, error, hint, children, className = '' }) {
  return (
    <div className={className}>
      {label && (
        <label className="block text-[13.5px] font-semibold text-slate-700 mb-1.5">
          {label}
          {required && <span className="text-red-600 ml-0.5">*</span>}
        </label>
      )}
      {children}
      {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
      {!error && hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

export const inputClass =
  'w-full px-3.5 py-2.5 text-[14.5px] bg-white border border-[#CED9D4] rounded-lg text-[#0F1E36] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E] transition-colors disabled:bg-slate-50 disabled:text-slate-500';

export const selectClass = `${inputClass} cursor-pointer`;

// Shared 10-digit phone sanitizer helper for all forms across the app
export const sanitizePhone = (value) => String(value || '').replace(/\D/g, '').slice(0, 10);

// Reusable Password input with show/hide eye toggle
export function PasswordInput({ className = '', ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        className={`${inputClass} pr-11 ${className}`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-[#174236] hover:bg-[#EFF5F2] transition-colors cursor-pointer"
      >
        {visible ? <Eye className="w-4.5 h-4.5" /> : <EyeOff className="w-4.5 h-4.5" />}
      </button>
    </div>
  );
}

// Global Confirm Dialog
export function ConfirmDialog({ state }) {
  if (!state) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#0F1E36]/50 backdrop-blur-[2px] print-hide">
      <div className="w-full max-w-md bg-white rounded-xl border border-[#DCE5E1] shadow-2xl p-6 animate-pf-in">
        <div className="flex items-start gap-3.5">
          <div className={`p-2.5 rounded-lg shrink-0 ${state.danger ? 'bg-red-50 text-red-600' : 'bg-[#EFF6F3] text-[#2F6F5E]'}`}>
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-[17px] font-bold text-[#0F1E36]">{state.title}</h3>
            <p className="mt-1.5 text-[14px] text-slate-600 leading-relaxed">{state.message}</p>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <Button variant="secondary" size="sm" onClick={state.onCancel}>
            Cancel
          </Button>
          <Button variant={state.danger ? 'danger' : 'primary'} size="sm" onClick={state.onConfirm}>
            {state.confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

// Toast Notification Stack
export function ToastStack({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;
  return (
    <div className="fixed bottom-5 right-5 z-[70] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none print-hide">
      {toasts.map((t) => {
        const icon =
          t.type === 'error' ? (
            <XCircle className="w-4.5 h-4.5 text-red-600 shrink-0" />
          ) : t.type === 'info' ? (
            <Info className="w-4.5 h-4.5 text-[#0F1E36] shrink-0" />
          ) : (
            <CheckCircle2 className="w-4.5 h-4.5 text-[#2F6F5E] shrink-0" />
          );
        const border =
          t.type === 'error'
            ? 'border-red-200'
            : t.type === 'info'
              ? 'border-slate-200'
              : 'border-[#C1DDD1]';
        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 bg-white border ${border} shadow-xl rounded-xl px-4 py-3.5 text-sm text-[#0F1E36] animate-pf-in`}
          >
            <div className="mt-0.5">{icon}</div>
            <p className="flex-1 text-[13.5px] leading-relaxed font-medium">{t.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
