/**
 * @file Layout wrapper for authenticated Super Admin screens with sticky PaperFlow footer.
 */
import React, { useState } from 'react';
import { SA_NAV_GROUPS, SA_NAV_ITEMS, SuperAdminSidebar } from './SuperAdminSidebar.jsx';
import { SuperAdminTopbar } from './SuperAdminTopbar.jsx';

export function SuperAdminLayout({ activePage, onNavigate, onLogout, children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const current = SA_NAV_ITEMS.find((n) => n.id === activePage) || SA_NAV_ITEMS[0];
  const currentGroup = SA_NAV_GROUPS.find((g) => g.items.some((i) => i.id === current.id));

  return (
    <div className="min-h-screen w-full flex bg-[#F3F6F5] text-[#0F1E36] overflow-x-clip">
      {mobileOpen && (
        <div className="fixed inset-0 z-30 bg-[#0F1E36]/45 backdrop-blur-[1px] lg:hidden" onClick={() => setMobileOpen(false)} />
      )}
      <SuperAdminSidebar
        activePage={activePage}
        onNavigate={onNavigate}
        onLogout={onLogout}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />
      <div className="flex-1 flex flex-col min-w-0 w-full lg:pl-[278px]">
        <SuperAdminTopbar
          title={current.label}
          groupLabel={currentGroup?.label}
          onOpenMenu={() => setMobileOpen(true)}
          onLogout={onLogout}
        />
        <main className="flex-1 w-full min-w-0 p-4 sm:p-6 lg:p-7 max-w-[1480px] mx-auto">
          {children}
        </main>

        {/* Sticky Constant Application Footer */}
        <footer className="sticky bottom-0 z-10 w-full border-t border-[#DCE5E1] bg-white/95 backdrop-blur-md px-4 sm:px-6 lg:px-8 py-2.5 shadow-[0_-2px_10px_-4px_rgba(15,30,54,0.06)]">
          <div className="max-w-[1480px] mx-auto flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2.5 text-[12.5px] text-slate-500 text-center">
            <span>© 2026 PaperFlow ERP. All Rights Reserved.</span>
            <span className="hidden sm:inline text-slate-300">•</span>
            <span>
              Designed &amp; Developed by{' '}
              <a
                href={import.meta.env.VITE_COMPANY_WEBSITE_URL || 'https://requinsolutions.com/'}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#174236] hover:text-[#2F6F5E] underline decoration-[#9EC4B4] underline-offset-2 transition-colors"
              >
                Requin Solutions Pvt. Ltd.
              </a>{' '}
              <span className="text-rose-500" aria-hidden="true">❤️</span>
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
