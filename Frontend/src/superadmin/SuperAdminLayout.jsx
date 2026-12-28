/**
 * @file Layout wrapper for authenticated Super Admin screens.
 */
import React, { useState } from 'react';
import { SA_NAV_ITEMS, SuperAdminSidebar } from './SuperAdminSidebar.jsx';
import { SuperAdminTopbar } from './SuperAdminTopbar.jsx';

export function SuperAdminLayout({ activePage, onNavigate, onLogout, children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const current = SA_NAV_ITEMS.find((n) => n.id === activePage) || SA_NAV_ITEMS[0];

  return (
    <div className="min-h-screen flex bg-[#F1F5F9] text-[#0B172A]">
      {mobileOpen && (
        <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}
      <SuperAdminSidebar activePage={activePage} onNavigate={onNavigate} mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0">
        <SuperAdminTopbar title={current.label} onOpenMenu={() => setMobileOpen(true)} onLogout={onLogout} />
        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
