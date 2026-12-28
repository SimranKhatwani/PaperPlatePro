/**
 * @file Dark navy vertical sidebar with teal active state for Super Admin portal.
 */
import React from 'react';
import { LayoutDashboard, Building2, Users, Layers, CreditCard, History, ShieldCheck, X } from 'lucide-react';

export const SA_NAV_ITEMS = [
  { id: 'dashboard', path: '/sd/dashboard', label: 'Platform Overview', icon: LayoutDashboard },
  { id: 'tenants', path: '/sd/tenants', label: 'Tenant Management', icon: Building2 },
  { id: 'users', path: '/sd/users', label: 'Platform Users', icon: Users },
  { id: 'plans', path: '/sd/plans', label: 'SaaS Plans', icon: Layers },
  { id: 'subscriptions', path: '/sd/subscriptions', label: 'Subscriptions', icon: CreditCard },
  { id: 'audit-logs', path: '/sd/audit-logs', label: 'Audit Logs', icon: History },
];

export function SuperAdminSidebar({ activePage, onNavigate, mobileOpen, onClose }) {
  return (
    <aside
      className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[260px] bg-white border-r border-[#E2E7EE] text-[#0F1E36] flex flex-col transition-transform duration-200 ${
        mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
      }`}
    >
      <div className="h-[68px] px-5 flex items-center justify-between border-b border-[#E2E7EE] shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#EEF5F2] border border-[#CFE2DA] flex items-center justify-center text-[#2F6F5E]">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#0F1E36] leading-tight">PaperFlow SaaS</p>
            <p className="text-[11px] font-medium text-[#2F6F5E]">Super Admin</p>
          </div>
        </div>
        <button type="button" onClick={onClose} className="lg:hidden p-1 text-slate-500 hover:text-[#0F1E36] cursor-pointer">
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {SA_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => { onNavigate(item.id); onClose?.(); }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#EEF5F2] text-[#174236] border border-[#CFE2DA]'
                  : 'text-slate-700 hover:bg-[#F5F7FA] hover:text-[#0F1E36] border border-transparent'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#2F6F5E]' : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-[#E2E7EE] text-[11px] text-slate-500">
        Platform Governance Portal
      </div>
    </aside>
  );
}
