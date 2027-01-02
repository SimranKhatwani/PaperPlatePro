/**
 * @file Application shell with EXACTLY the 12 finalized ERP modules.
 * Enforces URL-sync routing (unknown/removed URLs redirect to /dashboard),
 * JWT authentication via AuthContext, branch switcher, and RBAC sidebar filtering.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Database,
  ShoppingCart,
  ShieldCheck,
  Boxes,
  FileSpreadsheet,
  Factory,
  Truck,
  Undo2,
  Scale,
  BarChart3,
  Users,
  Menu,
  X,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Building2,
  ChevronRight,
  CheckSquare,
  Settings,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { LoginPage } from './components/auth/LoginPage.jsx';
import { LandingPage } from './components/landing/LandingPage.jsx';
import { SuperAdminRoutes } from './superadmin/SuperAdminRoutes.jsx';
import { BrandMark, ConfirmDialog, ToastStack } from './components/ui/Primitives.jsx';
import { NotificationBell } from './components/ui/NotificationBell.jsx';
import { NotFoundPage } from './components/ui/NotFoundPage.jsx';
import { DashboardModule } from './components/modules/DashboardModule.jsx';
import { MasterDataModule } from './components/modules/MasterDataModule.jsx';
import { PurchaseModule } from './components/modules/PurchaseModule.jsx';
import { QualityControlModule } from './components/modules/QualityControlModule.jsx';
import { InventoryModule } from './components/modules/InventoryModule.jsx';
import { SalesModule } from './components/modules/SalesModule.jsx';
import { ApprovalsModule } from './components/modules/ApprovalsModule.jsx';
import { ProductionModule } from './components/modules/ProductionModule.jsx';
import { DispatchModule } from './components/modules/DispatchModule.jsx';
import { ReturnsModule } from './components/modules/ReturnsModule.jsx';
import { FinancialAdjustmentsModule } from './components/modules/FinancialAdjustmentsModule.jsx';
import { ReportsAdminModule } from './components/modules/ReportsAdminModule.jsx';
import { UsersPermissionsModule } from './components/modules/UsersPermissionsModule.jsx';
import { SettingsModule } from './components/modules/SettingsModule.jsx';

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { id: 'dashboard', path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, perms: ['dashboard:view'] },
      { id: 'master-data', path: '/master-data', label: 'Master Data', icon: Database, perms: ['customers:read', 'suppliers:read', 'raw_materials:read', 'finished_goods:read'] },
    ],
  },
  {
    label: 'Operations',
    items: [
      { id: 'purchase', path: '/purchase', label: 'Purchase', icon: ShoppingCart, perms: ['purchase_orders:read', 'grn:read'] },
      { id: 'qc', path: '/qc', label: 'Quality Control (QC)', icon: ShieldCheck, perms: ['qc:read', 'qc:inspect'] },
      { id: 'inventory', path: '/inventory', label: 'Inventory & Stock', icon: Boxes, perms: ['inventory:view', 'roll_traceability:view'] },
      { id: 'production', path: '/production', label: 'Production', icon: Factory, perms: ['work_orders:read', 'production:read', 'packaging:read'] },
    ],
  },
  {
    label: 'Sales & Finance',
    items: [
      { id: 'sales', path: '/sales', label: 'Sales & Billing', icon: FileSpreadsheet, perms: ['sales_orders:read', 'invoices:read'] },
      { id: 'approvals', path: '/approvals', label: 'Approvals', icon: CheckSquare, perms: ['sales_orders:read', 'sales_orders:approve'] },
      { id: 'dispatch', path: '/dispatch', label: 'Delivery & Dispatch', icon: Truck, perms: ['dispatch:read', 'delivery:read'] },
      { id: 'returns', path: '/returns', label: 'Returns', icon: Undo2, perms: ['returns:read'] },
      { id: 'financial-adjustments', path: '/financial-adjustments', label: 'Financial Adjustments', icon: Scale, perms: ['financial_adjustments:read'] },
    ],
  },
  {
    label: 'Administration',
    items: [
      { id: 'reports', path: '/reports', label: 'Reports & Administration', icon: BarChart3, perms: ['reports:view'] },
      { id: 'users', path: '/users', label: 'User & Permissions', icon: Users, perms: ['users:read', 'branches:manage'] },
      { id: 'settings', path: '/settings', label: 'Settings', icon: Settings, perms: ['settings:manage', 'audit_logs:view'] },
    ],
  },
];

const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

const resolvePageFromUrl = () => {
  const clean = window.location.pathname.replace(/\/+$/, '') || '/dashboard';
  if (clean === '/' || clean === '/login') return 'dashboard';
  const found = NAV_ITEMS.find((n) => n.path === clean);
  return found ? found.id : 'not-found';
};

const getInitials = (name) => {
  if (!name) return 'U';
  const parts = String(name).trim().split(/\s+/);
  return parts.length >= 2
    ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    : parts[0].slice(0, 2).toUpperCase();
};

function ErpShell() {
  const { user, tenant, branches, activeBranchId, setActiveBranchId, loading, logout, canAny, toasts, dismissToast, confirmState } = useAuth();
  const [activePage, setActivePage] = useState(resolvePageFromUrl);
  const [authView, setAuthView] = useState(() =>
    window.location.pathname.replace(/\/+$/, '') === '/login' ? 'login' : 'landing'
  );
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  // Enforce clean URLs while keeping `/` (landing), `/login` (tenant login), and `/dashboard`+ intact
  useEffect(() => {
    const syncFromUrl = () => {
      const clean = window.location.pathname.replace(/\/+$/, '') || '/';
      if (clean === '/login') {
        setAuthView('login');
        return;
      }
      if (clean === '/') {
        setAuthView('landing');
        return;
      }
      const matched = NAV_ITEMS.find((n) => n.path === clean);
      if (matched) {
        setActivePage(matched.id);
      } else if (user) {
        setActivePage('not-found');
      } else {
        window.history.replaceState(null, '', '/');
        setAuthView('landing');
      }
    };

    if (!loading) syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, [user, loading]);

  const goToLogin = () => {
    window.history.pushState(null, '', '/login');
    setAuthView('login');
    window.scrollTo({ top: 0 });
  };

  const visibleGroups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => canAny(item.perms)),
      })).filter((group) => group.items.length > 0),
    [canAny]
  );

  const visibleItems = useMemo(() => visibleGroups.flatMap((g) => g.items), [visibleGroups]);

  // If the current page is not permitted for this user, redirect to their first allowed module (never overwrite 404)
  useEffect(() => {
    if (!user || loading || visibleItems.length === 0 || activePage === 'not-found') return;
    if (!visibleItems.some((item) => item.id === activePage)) {
      const firstAllowed = visibleItems[0];
      setActivePage(firstAllowed.id);
      window.history.replaceState(null, '', firstAllowed.path);
    }
  }, [user, loading, activePage, visibleItems]);

  const navigate = (id) => {
    const target = NAV_ITEMS.find((n) => n.id === id) || NAV_ITEMS[0];
    setActivePage(target.id);
    window.history.pushState(null, '', target.path);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#F3F6F5] text-slate-600">
        <BrandMark size={40} />
        <p className="text-[15px] font-semibold text-[#174236]">Loading PaperFlow ERP...</p>
      </div>
    );
  }

  if (!user) {
    if (authView === 'login') {
      return (
        <>
          <LoginPage />
          <ToastStack toasts={toasts} onDismiss={dismissToast} />
        </>
      );
    }
    return (
      <>
        <LandingPage onSignIn={goToLogin} />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (activePage === 'not-found') {
    return (
      <>
        <NotFoundPage />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activePage) || NAV_ITEMS[0];
  const currentGroup = NAV_GROUPS.find((g) => g.items.some((i) => i.id === currentNav.id));

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard': return <DashboardModule onNavigate={navigate} />;
      case 'master-data': return <MasterDataModule />;
      case 'purchase': return <PurchaseModule />;
      case 'qc': return <QualityControlModule />;
      case 'inventory': return <InventoryModule />;
      case 'sales': return <SalesModule />;
      case 'approvals': return <ApprovalsModule />;
      case 'production': return <ProductionModule />;
      case 'dispatch': return <DispatchModule />;
      case 'returns': return <ReturnsModule />;
      case 'financial-adjustments': return <FinancialAdjustmentsModule />;
      case 'reports': return <ReportsAdminModule />;
      case 'users': return <UsersPermissionsModule />;
      case 'settings': return <SettingsModule />;
      case 'not-found': return <NotFoundPage onGoHome={() => navigate(visibleItems[0]?.id || 'dashboard')} />;
      default: return <NotFoundPage onGoHome={() => navigate(visibleItems[0]?.id || 'dashboard')} />;
    }
  };

  const expanded = !collapsed || mobileOpen;

  return (
    <div className="min-h-screen w-full flex bg-[#F3F6F5] text-[#0F1E36] overflow-x-clip">
      {mobileOpen && (
        <div className="fixed inset-0 z-30 bg-[#0F1E36]/45 backdrop-blur-[1px] lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* Sidebar — fixed to full viewport height on desktop so it never leaves blank space when scrolling */}
      <aside
        className={`fixed top-0 left-0 z-40 h-screen bg-white border-r border-[#DCE5E1] flex flex-col shrink-0 transition-all duration-200 shadow-[1px_0_12px_rgba(15,30,54,0.03)] ${collapsed ? 'lg:w-[80px]' : 'lg:w-[278px]'
          } ${mobileOpen ? 'translate-x-0 w-[280px]' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand */}
        <div className="h-[64px] border-b border-[#E6ECE9] flex items-center justify-between px-4 shrink-0">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className={`flex items-center gap-3 cursor-pointer min-w-0 ${!expanded ? 'mx-auto' : ''}`}
          >
            <BrandMark size={34} />
            {expanded && (
              <div className="text-left min-w-0">
                <p className="text-[17.5px] font-extrabold text-[#0F1E36] leading-tight tracking-tight truncate">
                  PaperFlow ERP
                </p>
                <p className="text-[10px] font-bold tracking-[0.12em] text-[#2F6F5E] uppercase leading-tight mt-0.5">
                  Manufacturing
                </p>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Grouped Navigation (fills available height with larger module text, no visible scrollbar) */}
        <nav className="flex-1 overflow-y-auto no-scrollbar px-3 py-3 flex flex-col justify-start gap-4" aria-label="Main navigation">
          {visibleGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              {expanded && (
                <p className="px-3 mb-1.5 text-[11.5px] font-bold uppercase tracking-[0.1em] text-slate-400">
                  {group.label}
                </p>
              )}
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      title={!expanded ? item.label : undefined}
                      className={`group w-full flex items-center rounded-xl transition-all duration-150 cursor-pointer ${!expanded ? 'justify-center p-2.5' : 'gap-3 px-3.5 py-2 text-left'
                        } ${isActive
                          ? 'bg-gradient-to-r from-[#174236] via-[#21594A] to-[#2F6F5E] text-white shadow-[0_6px_14px_-6px_rgba(23,66,54,0.5)]'
                          : 'text-[#334155] hover:bg-[#EFF5F2] hover:text-[#174236]'
                        }`}
                    >
                      <Icon
                        className={`w-[20px] h-[20px] shrink-0 transition-colors ${isActive ? 'text-[#AEE6D2]' : 'text-slate-400 group-hover:text-[#2F6F5E]'
                          }`}
                      />
                      {expanded && (
                        <span className={`text-[15.5px] leading-snug truncate ${isActive ? 'font-bold' : 'font-medium'}`}>
                          {item.label}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Sidebar Collapse Footer (single Logout kept in top header) */}
        <div className="hidden lg:flex border-t border-[#E6ECE9] p-3 bg-[#F9FBFA] shrink-0 justify-end">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="inline-flex items-center justify-center gap-2 p-2 rounded-lg text-slate-500 hover:text-[#174236] hover:bg-[#E8F1ED] cursor-pointer shrink-0 transition-colors w-full"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="w-[18px] h-[18px]" /> : (
              <>
                <PanelLeftClose className="w-[18px] h-[18px]" />
                <span className="text-[13px] font-semibold">Collapse</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Content Area */}
      <div className={`flex-1 flex flex-col min-w-0 w-full pt-[60px] sm:pt-[72px] transition-all duration-200 ${collapsed ? 'lg:pl-[80px]' : 'lg:pl-[278px]'}`}>
        {/* Fixed Topbar */}
        <header className={`fixed top-0 right-0 left-0 z-30 h-[60px] sm:h-[72px] bg-white/95 backdrop-blur-md border-b border-[#DCE5E1] px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3 transition-all duration-200 ${collapsed ? 'lg:left-[80px]' : 'lg:left-[278px]'}`}>
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:bg-[#EFF5F2] cursor-pointer shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-2">
              {currentGroup && (
                <span className="hidden md:inline-flex items-center gap-1.5 text-[13.5px] font-medium text-slate-400 shrink-0">
                  {currentGroup.label}
                  <ChevronRight className="w-4 h-4 text-slate-300" />
                </span>
              )}
              <span className="text-[15.5px] sm:text-[18.5px] font-extrabold text-[#0F1E36] truncate tracking-tight">
                {currentNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {branches.length > 0 && (
              <div className="hidden sm:flex items-center gap-2 bg-[#F4F8F6] border border-[#D4E0DA] rounded-lg px-3 py-1.5">
                <Building2 className="w-4 h-4 text-[#2F6F5E] shrink-0" />
                <select
                  value={activeBranchId}
                  onChange={(e) => setActiveBranchId(e.target.value)}
                  className="text-[13.5px] font-semibold bg-transparent text-[#0F1E36] focus:outline-none cursor-pointer max-w-[200px]"
                  aria-label="Active Branch"
                >
                  {branches.map((b) => (
                    <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>
                  ))}
                </select>
              </div>
            )}

            <NotificationBell onNavigate={navigate} />

            {/* Tenant Admin / User Profile Section */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((p) => !p)}
                className="inline-flex items-center gap-2 pl-1 pr-2 py-1 rounded-lg hover:bg-[#F4F8F6] border border-transparent hover:border-[#DCE5E1] transition-colors cursor-pointer"
                aria-label="User profile"
              >
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-br from-[#174236] to-[#2F6F5E] text-white text-[12px] sm:text-[13px] font-bold flex items-center justify-center shrink-0 shadow-xs">
                  {getInitials(user.name)}
                </div>
                <div className="hidden md:block text-left leading-tight">
                  <p className="text-[13px] font-bold text-[#0F1E36] max-w-[150px] truncate">{user.name}</p>
                  <p className="text-[11px] text-[#2F6F5E] font-semibold max-w-[150px] truncate">
                    {user.is_tenant_admin ? 'Tenant Admin' : ((user.role_assignments_embedded || [])[0]?.role_name?.replace(/_/g, ' ') || 'User')}
                  </p>
                </div>
              </button>

              {profileOpen && (
                <div className="fixed left-3 right-3 top-[66px] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[340px] bg-white border border-[#DCE5E1] rounded-xl shadow-xl overflow-hidden z-50">
                  <div className="px-4 py-3.5 bg-[#F8FBFA] border-b border-[#DCE5E1] flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#174236] to-[#2F6F5E] text-white text-[14px] font-bold flex items-center justify-center shrink-0">
                      {getInitials(user.name)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-extrabold text-[#0F1E36] break-words">{user.name}</p>
                      <p className="text-[11.5px] text-slate-500 break-all">{user.email}</p>
                    </div>
                  </div>
                  <div className="p-4 space-y-2.5 text-[12.5px]">
                    <div className="flex items-start justify-between gap-4">
                      <span className="text-slate-500 shrink-0">Role</span>
                      <span className="font-bold text-[#174236] text-right">
                        {user.is_tenant_admin ? 'Tenant Admin' : ((user.role_assignments_embedded || []).map((r) => r.role_name).join(', ') || 'User')}
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-4">
                      <span className="text-slate-500 shrink-0">Workspace</span>
                      <span className="font-semibold text-[#0F1E36] text-right">{tenant?.business_name || '—'}</span>
                    </div>
                    <div className="flex items-start justify-between gap-4">
                      <span className="text-slate-500 shrink-0">Branch</span>
                      <span className="font-semibold text-[#0F1E36] text-right">
                        {branches.find((b) => b.branch_id === activeBranchId)?.branch_name || 'All'}
                      </span>
                    </div>
                  </div>
                  <div className="px-3.5 py-2.5 border-t border-[#EDF2F0] flex items-center justify-between gap-2 bg-[#FAFCFB]">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        navigate('settings');
                      }}
                      className="text-[12px] font-semibold text-[#174236] hover:underline cursor-pointer"
                    >
                      Business Settings
                    </button>
                    <button
                      type="button"
                      onClick={() => setProfileOpen(false)}
                      className="text-[12px] font-medium text-slate-500 hover:text-slate-700 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={logout}
              aria-label="Logout"
              className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 hover:border-red-300 px-2.5 py-2 sm:px-3.5 rounded-lg transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* Mobile Branch Switcher Strip (shown only on narrow phones) */}
        {branches.length > 0 && (
          <div className="sm:hidden px-3 py-2 bg-[#F4F8F6] border-b border-[#DCE5E1] flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#2F6F5E] shrink-0" />
            <select
              value={activeBranchId}
              onChange={(e) => setActiveBranchId(e.target.value)}
              className="flex-1 min-w-0 text-[13px] font-semibold bg-transparent text-[#0F1E36] focus:outline-none cursor-pointer"
              aria-label="Active Branch"
            >
              {branches.map((b) => (
                <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>
              ))}
            </select>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 w-full min-w-0 px-3 pt-3 pb-20 sm:px-6 sm:pt-6 sm:pb-20 lg:px-7 lg:pt-7 lg:pb-20 max-w-[1480px] mx-auto">
          {renderPage()}
        </main>

        {/* Fixed Constant Application Footer */}
        <footer className={`fixed bottom-0 right-0 left-0 z-20 border-t border-[#DCE5E1] bg-white/95 backdrop-blur-md px-4 sm:px-6 lg:px-8 py-2.5 shadow-[0_-2px_10px_-4px_rgba(15,30,54,0.06)] transition-all duration-200 print-hide ${collapsed ? 'lg:left-[80px]' : 'lg:left-[278px]'}`}>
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

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
      {confirmState && <ConfirmDialog state={confirmState} />}
    </div>
  );
}

export default function App() {
  // Strictly isolate /sd/* Platform Super Admin portal from the Tenant ERP
  const isSuperAdminPath =
    typeof window !== 'undefined' &&
    (window.location.pathname === '/sd' || window.location.pathname.startsWith('/sd/'));

  if (isSuperAdminPath) {
    return <SuperAdminRoutes />;
  }

  return (
    <AuthProvider>
      <ErpShell />
    </AuthProvider>
  );
}
