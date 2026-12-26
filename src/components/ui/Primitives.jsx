import React from 'react';
import { X, AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';

// Primary Brand Emblem SVG (used in sidebar & invoice preview)
export function BrandMark({ size = 30 }) {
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
      <rect width="40" height="40" rx="9" fill="#0F1E36" />
      <ellipse cx="20" cy="15.5" rx="11" ry="4.2" stroke="#FFFFFF" strokeWidth="2.1" />
      <path d="M9.5 21.5C12.2 24.4 15.8 25.7 20 25.7C24.2 25.7 27.8 24.4 30.5 21.5" stroke="#6FB59F" strokeWidth="2.2" strokeLinecap="round" />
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
    primary: 'bg-[#0F1E36] text-white hover:bg-[#182C4A] border border-transparent',
    accent: 'bg-[#2F6F5E] text-white hover:bg-[#25594B] border border-transparent',
    secondary: 'bg-white text-[#0F1E36] hover:bg-slate-50 border border-[#D8E0EA]',
    ghost: 'bg-transparent text-slate-600 hover:text-[#0F1E36] hover:bg-slate-100 border border-transparent',
    danger: 'bg-red-600 text-white hover:bg-red-700 border border-transparent',
    dangerOutline: 'bg-white text-red-700 hover:bg-red-50 border border-red-200',
  };
  const sizes = {
    sm: 'px-3.5 py-2 text-[13px] gap-1.5',
    md: 'px-4 py-2.5 text-[14px] gap-2',
    lg: 'px-5 py-3 text-[15px] gap-2',
  };
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6F5E]/40 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

// Unboxed semantic status text
export function StatusText({ status }) {
  const key = String(status || '').toLowerCase();
  let color = 'text-slate-600';
  if (['paid', 'approved', 'completed', 'packed', 'active', 'confirmed', 'issued', 'processed', 'invoiced'].includes(key)) {
    color = 'text-[#1E5E4B]';
  } else if (['partially paid', 'qc pending', 'in progress', 'planned', 'warning', 'low stock'].includes(key)) {
    color = 'text-amber-700';
  } else if (['unpaid', 'cancelled', 'overdue', 'critical', 'damaged'].includes(key)) {
    color = 'text-red-700';
  }
  return <span className={`text-[13px] font-semibold whitespace-nowrap ${color}`}>{status || '—'}</span>;
}

// Section tab strip
export function SectionTabs({ tabs, active, onChange }) {
  return (
    <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-[#E2E7EE] print-hide">
      {tabs.map((tab) => {
        const isActive = active === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`px-4 py-2.5 text-[14px] font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              isActive
                ? 'border-[#2F6F5E] text-[#0F1E36] font-semibold'
                : 'border-transparent text-slate-500 hover:text-[#0F1E36] hover:border-slate-300'
            }`}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span className={`ml-1.5 text-[13px] tabular-nums ${isActive ? 'text-[#2F6F5E]' : 'text-slate-400'}`}>
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// Clean single-elevation KPI card with comfortable type scale
export function KpiCard({ label, value, subtext, tone = 'default', onClick }) {
  const toneClass =
    tone === 'accent'
      ? 'text-[#1E5E4B]'
      : tone === 'warning'
        ? 'text-amber-700'
        : tone === 'danger'
          ? 'text-red-700'
          : 'text-[#0F1E36]';

  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left w-full bg-white border border-[#E2E7EE] rounded-lg p-5 ${
        onClick ? 'hover:border-[#2F6F5E]/60 transition-colors cursor-pointer' : ''
      }`}
    >
      <p className="text-[13px] font-medium text-slate-500 truncate">{label}</p>
      <p className={`mt-2 text-2xl font-bold tabular-nums tracking-tight ${toneClass}`}>{value}</p>
      {subtext && <p className="mt-1.5 text-[13px] text-slate-500 truncate">{subtext}</p>}
    </Tag>
  );
}

// Page header inside main viewport
export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6 print-hide">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-[#0F1E36] tracking-tight">{title}</h1>
        {subtitle && <p className="text-[14.5px] text-slate-500 mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap shrink-0">{actions}</div>}
    </div>
  );
}

// Reusable accessible Modal dialog
export function Modal({ open, onClose, title, subtitle, width = 'max-w-2xl', children, footer }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1E36]/45 backdrop-blur-[1px] print-hide">
      <div
        className={`w-full ${width} max-h-[92vh] bg-white rounded-lg border border-[#E2E7EE] shadow-xl flex flex-col animate-pf-in`}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E2E7EE] shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[#0F1E36] truncate">{title}</h2>
            {subtitle && <p className="text-[13px] text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-6 py-5 overflow-y-auto flex-1 min-h-0">{children}</div>
        {footer && (
          <div className="px-6 py-4 border-t border-[#E2E7EE] bg-slate-50/70 rounded-b-lg flex items-center justify-end gap-2.5 shrink-0">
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
        <label className="block text-[13.5px] font-medium text-slate-700 mb-1.5">
          {label}
          {required && <span className="text-red-600 ml-0.5">*</span>}
        </label>
      )}
      {children}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {!error && hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

export const inputClass =
  'w-full px-3.5 py-2.5 text-[14px] bg-white border border-[#D4DCE6] rounded-md text-[#0F1E36] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E] transition-colors disabled:bg-slate-50 disabled:text-slate-500';

export const selectClass = `${inputClass} cursor-pointer`;

// Global Confirm Dialog
export function ConfirmDialog({ state }) {
  if (!state) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#0F1E36]/50 print-hide">
      <div className="w-full max-w-md bg-white rounded-lg border border-[#E2E7EE] shadow-xl p-6 animate-pf-in">
        <div className="flex items-start gap-3">
          <div className={`p-2 rounded-md shrink-0 ${state.danger ? 'bg-red-50 text-red-600' : 'bg-[#F2F7F5] text-[#2F6F5E]'}`}>
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-[#0F1E36]">{state.title}</h3>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{state.message}</p>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-end gap-2">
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
            <XCircle className="w-4 h-4 text-red-600 shrink-0" />
          ) : t.type === 'info' ? (
            <Info className="w-4 h-4 text-[#0F1E36] shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#2F6F5E] shrink-0" />
          );
        const border =
          t.type === 'error'
            ? 'border-red-200'
            : t.type === 'info'
              ? 'border-slate-200'
              : 'border-[#C7DDD5]';
        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 bg-white border ${border} shadow-lg rounded-lg px-4 py-3 text-sm text-[#0F1E36] animate-pf-in`}
          >
            <div className="mt-0.5">{icon}</div>
            <p className="flex-1 text-[13px] leading-relaxed font-medium">{t.message}</p>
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
