/**
 * @file Topbar for the Platform Super Admin portal — aligned with PaperFlow ERP shell.
 */
import React from 'react';
import { LogOut, Menu, ChevronRight } from 'lucide-react';
import { useSuperAdmin } from './SuperAdminContext.jsx';

const getInitials = (name) => {
  if (!name) return 'SA';
  const parts = String(name).trim().split(/\s+/);
  return parts.length >= 2
    ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    : parts[0].slice(0, 2).toUpperCase();
};

export function SuperAdminTopbar({ title, groupLabel, onOpenMenu, onLogout }) {
  const { admin } = useSuperAdmin();
  return (
    <header className="sticky top-0 z-20 h-[68px] w-full bg-white/95 backdrop-blur-md border-b border-[#DCE5E1] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMenu}
          className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:bg-[#EFF5F2] cursor-pointer shrink-0"
          aria-label="Open navigation"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 min-w-0">
          {groupLabel && (
            <span className="hidden md:inline-flex items-center gap-1.5 text-[13.5px] font-medium text-slate-400 shrink-0">
              {groupLabel}
              <ChevronRight className="w-4 h-4 text-slate-300" />
            </span>
          )}
          <h1 className="text-[17.5px] sm:text-[18.5px] font-extrabold text-[#0F1E36] tracking-tight truncate">
            {title}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <div className="hidden sm:flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#174236] to-[#2F6F5E] text-white text-[13px] font-bold flex items-center justify-center shrink-0 shadow-xs">
            {getInitials(admin?.name)}
          </div>
          <div className="hidden md:block text-left leading-tight">
            <p className="text-[13.5px] font-bold text-[#0F1E36] max-w-[180px] truncate">{admin?.name}</p>
            <p className="text-[11.5px] text-slate-500 max-w-[180px] truncate">{admin?.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-slate-600 hover:text-red-700 bg-white hover:bg-red-50 border border-[#DCE5E1] hover:border-red-200 px-3.5 py-2 rounded-lg transition-colors cursor-pointer shrink-0"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">Logout</span>
        </button>
      </div>
    </header>
  );
}
