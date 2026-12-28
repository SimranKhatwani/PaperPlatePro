/**
 * @file Topbar for the Platform Super Admin portal.
 */
import React from 'react';
import { LogOut, Menu } from 'lucide-react';
import { useSuperAdmin } from './SuperAdminContext.jsx';

export function SuperAdminTopbar({ title, onOpenMenu, onLogout }) {
  const { admin } = useSuperAdmin();
  return (
    <header className="sticky top-0 z-20 h-[68px] bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button type="button" onClick={onOpenMenu} className="lg:hidden p-2 -ml-2 rounded text-slate-600 hover:bg-slate-100 cursor-pointer">
          <Menu className="w-5 h-5" />
        </button>
        <h1 className="text-base sm:text-lg font-bold text-[#0B172A] truncate">{title}</h1>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <div className="hidden sm:block text-right">
          <p className="text-xs font-semibold text-[#0B172A]">{admin?.name}</p>
          <p className="text-[11px] text-slate-500">{admin?.email}</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-red-600 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" /> Logout
        </button>
      </div>
    </header>
  );
}
