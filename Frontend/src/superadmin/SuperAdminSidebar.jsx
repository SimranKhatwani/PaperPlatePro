/**
 * @file Fixed full-height sidebar matching PaperFlow ERP green aesthetic for Super Admin portal.
 */
import React from 'react';
import {
  LayoutDashboard,
  Building2,
  Users,
  Layers,
  CreditCard,
  History,
  ShieldCheck,
  LogOut,
  X,
} from 'lucide-react';

export const SA_NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { id: 'dashboard', path: '/sd/dashboard', label: 'Platform Overview', icon: LayoutDashboard },
    ],
  },
  {
    label: 'Management',
    items: [
      { id: 'tenants', path: '/sd/tenants', label: 'Tenant Management', icon: Building2 },
      { id: 'users', path: '/sd/users', label: 'Platform Users', icon: Users },
      { id: 'plans', path: '/sd/plans', label: 'SaaS Plans', icon: Layers },
      { id: 'subscriptions', path: '/sd/subscriptions', label: 'Subscriptions', icon: CreditCard },
    ],
  },
  {
    label: 'Governance',
    items: [
      { id: 'audit-logs', path: '/sd/audit-logs', label: 'Audit Logs', icon: History },
    ],
  },
];

export const SA_NAV_ITEMS = SA_NAV_GROUPS.flatMap((g) => g.items);

export function SuperAdminSidebar({ activePage, onNavigate, onLogout, mobileOpen, onClose }) {
  return (
    <aside
      className={`fixed top-0 left-0 z-40 h-screen w-[278px] bg-white border-r border-[#DCE5E1] text-[#0F1E36] flex flex-col shrink-0 shadow-[1px_0_12px_rgba(15,30,54,0.03)] transition-transform duration-200 ${
        mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
      }`}
    >
      {/* Brand Header */}
      <div className="h-[68px] px-4 flex items-center justify-between border-b border-[#E6ECE9] shrink-0">
        <button
          type="button"
          onClick={() => { onNavigate('dashboard'); onClose?.(); }}
          className="flex items-center gap-3 cursor-pointer min-w-0 text-left"
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#174236] to-[#2F6F5E] text-white flex items-center justify-center shrink-0 shadow-xs">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[17.5px] font-extrabold text-[#0F1E36] leading-tight tracking-tight truncate">
              PaperFlow SaaS
            </p>
            <p className="text-[10.5px] font-bold tracking-[0.12em] text-[#2F6F5E] uppercase leading-tight mt-0.5">
              Super Admin
            </p>
          </div>
        </button>
        <button
          type="button"
          onClick={onClose}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto no-scrollbar px-3 py-5 space-y-6" aria-label="Super Admin navigation">
        {SA_NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-3 mb-2 text-[11.5px] font-bold uppercase tracking-[0.1em] text-slate-400">
              {group.label}
            </p>
            <div className="space-y-1.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => { onNavigate(item.id); onClose?.(); }}
                    className={`group w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left transition-all duration-150 cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-[#174236] via-[#21594A] to-[#2F6F5E] text-white shadow-[0_6px_14px_-6px_rgba(23,66,54,0.5)]'
                        : 'text-[#334155] hover:bg-[#EFF5F2] hover:text-[#174236]'
                    }`}
                  >
                    <Icon
                      className={`w-[20px] h-[20px] shrink-0 transition-colors ${
                        active ? 'text-[#AEE6D2]' : 'text-slate-400 group-hover:text-[#2F6F5E]'
                      }`}
                    />
                    <span className={`text-[15.5px] truncate ${active ? 'font-bold' : 'font-medium'}`}>
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Logout Footer */}
      <div className="border-t border-[#E6ECE9] p-3 bg-[#F9FBFA] shrink-0">
        <button
          type="button"
          onClick={onLogout}
          className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg text-[14px] font-semibold text-red-600 hover:text-red-700 bg-white hover:bg-red-50 border border-red-200/80 hover:border-red-300 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </aside>
  );
}
