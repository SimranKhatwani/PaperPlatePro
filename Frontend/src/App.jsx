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
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { LoginPage } from './components/auth/LoginPage.jsx';
import { LandingPage } from './components/landing/LandingPage.jsx';
import { SuperAdminRoutes } from './superadmin/SuperAdminRoutes.jsx';
import { BrandMark, ConfirmDialog, ToastStack } from './components/ui/Primitives.jsx';
import { DashboardModule } from './components/modules/DashboardModule.jsx';
import { MasterDataModule } from './components/modules/MasterDataModule.jsx';
import { PurchaseModule } from './components/modules/PurchaseModule.jsx';
import { QualityControlModule } from './components/modules/QualityControlModule.jsx';
import { InventoryModule } from './components/modules/InventoryModule.jsx';
import { SalesModule } from './components/modules/SalesModule.jsx';
import { ProductionModule } from './components/modules/ProductionModule.jsx';
import { DispatchModule } from './components/modules/DispatchModule.jsx';
import { ReturnsModule } from './components/modules/ReturnsModule.jsx';
import { FinancialAdjustmentsModule } from './components/modules/FinancialAdjustmentsModule.jsx';
import { ReportsAdminModule } from './components/modules/ReportsAdminModule.jsx';
import { UsersPermissionsModule } from './components/modules/UsersPermissionsModule.jsx';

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
      { id: 'dispatch', path: '/dispatch', label: 'Delivery & Dispatch', icon: Truck, perms: ['dispatch:read', 'delivery:read'] },
      { id: 'returns', path: '/returns', label: 'Returns', icon: Undo2, perms: ['returns:read'] },
      { id: 'financial-adjustments', path: '/financial-adjustments', label: 'Financial Adjustments', icon: Scale, perms: ['financial_adjustments:read'] },
    ],
  },
  {
    label: 'Administration',
    items: [
      { id: 'reports', path: '/reports', label: 'Reports & Administration', icon: BarChart3, perms: ['reports:view', 'audit_logs:view', 'settings:manage'] },
      { id: 'users', path: '/users', label: 'User & Permissions', icon: Users, perms: ['users:read', 'branches:manage'] },
    ],
  },
];

const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

const resolvePageFromUrl = () => {
  const clean = window.location.pathname.replace(/\/+$/, '') || '/dashboard';
  const found = NAV_ITEMS.find((n) => n.path === clean);
  return found ? found.id : 'dashboard';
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
        window.history.replaceState(null, '', '/dashboard');
        setActivePage('dashboard');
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
      case 'production': return <ProductionModule />;
      case 'dispatch': return <DispatchModule />;
      case 'returns': return <ReturnsModule />;
      case 'financial-adjustments': return <FinancialAdjustmentsModule />;
      case 'reports': return <ReportsAdminModule />;
      case 'users': return <UsersPermissionsModule />;
      default: return <DashboardModule onNavigate={navigate} />;
    }
  };

  const expanded = !collapsed || mobileOpen;

  return (
    <div className="min-h-screen w-full flex bg-[#F3F6F5] text-[#0F1E36] overflow-x-clip">
      {mobileOpen && (
        <div className="fixed inset-0 z-30 bg-[#0F1E36]/45 backdrop-blur-[1px] lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen bg-white border-r border-[#DCE5E1] flex flex-col shrink-0 transition-all duration-200 shadow-[1px_0_12px_rgba(15,30,54,0.03)] ${
          collapsed ? 'lg:w-[80px]' : 'lg:w-[278px]'
        } ${mobileOpen ? 'translate-x-0 w-[280px]' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand */}
        <div className="h-[72px] border-b border-[#E6ECE9] flex items-center justify-between px-4 shrink-0">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className={`flex items-center gap-3 cursor-pointer min-w-0 ${!expanded ? 'mx-auto' : ''}`}
          >
            <BrandMark size={36} />
            {expanded && (
              <div className="text-left min-w-0">
                <p className="text-[18px] font-extrabold text-[#0F1E36] leading-tight tracking-tight truncate">
                  PaperFlow ERP
                </p>
                <p className="text-[10.5px] font-bold tracking-[0.12em] text-[#2F6F5E] uppercase leading-tight mt-0.5">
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

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
          {visibleGroups.map((group) => (
            <div key={group.label}>
              {expanded && (
                <p className="px-3 mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-slate-400">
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
                      className={`group w-full flex items-center rounded-xl transition-all duration-150 cursor-pointer ${
                        !expanded ? 'justify-center p-3' : 'gap-3 px-3.5 py-2.5 text-left'
                      } ${
                        isActive
                          ? 'bg-gradient-to-r from-[#174236] via-[#21594A] to-[#2F6F5E] text-white shadow-[0_6px_16px_-6px_rgba(23,66,54,0.55)]'
                          : 'text-[#334155] hover:bg-[#EFF5F2] hover:text-[#174236]'
                      }`}
                    >
                      <Icon
                        className={`w-[19px] h-[19px] shrink-0 transition-colors ${
                          isActive ? 'text-[#AEE6D2]' : 'text-slate-400 group-hover:text-[#2F6F5E]'
                        }`}
                      />
                      {expanded && (
                        <span className={`text-[14.5px] truncate ${isActive ? 'font-bold' : 'font-medium'}`}>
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

        {/* Tenant & Collapse Footer */}
        <div className="border-t border-[#E6ECE9] p-3 bg-[#F9FBFA] shrink-0">
          <div className={`flex items-center gap-2.5 ${!expanded ? 'justify-center' : 'justify-between'}`}>
            {expanded && (
              <div className="flex items-center gap-2.5 min-w-0 pl-1">
                <div className="w-8 h-8 rounded-lg bg-[#E6F1EC] text-[#1E5345] border border-[#CFE2DA] flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-bold text-[#0F1E36] truncate leading-tight">
                    {tenant?.business_name || 'Workspace'}
                  </p>
                  <p className="text-[11.5px] text-slate-500 truncate leading-tight mt-0.5">
                    {tenant?.tenant_id || 'Active Tenant'}
                  </p>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="hidden lg:inline-flex p-2 rounded-lg text-slate-500 hover:text-[#174236] hover:bg-[#E8F1ED] cursor-pointer shrink-0 transition-colors"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelLeftOpen className="w-[18px] h-[18px]" /> : <PanelLeftClose className="w-[18px] h-[18px]" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Content Area */}
      <div className="flex-1 flex flex-col min-w-0 w-full">
        {/* Topbar */}
        <header className="sticky top-0 z-20 h-[72px] w-full bg-white/95 backdrop-blur-md border-b border-[#DCE5E1] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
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
              <span className="text-[17px] sm:text-[18.5px] font-extrabold text-[#0F1E36] truncate tracking-tight">
                {currentNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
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

            <div className="hidden md:flex items-center gap-2.5 pl-1 pr-2 py-1 rounded-lg">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#174236] to-[#2F6F5E] text-white text-[13px] font-bold flex items-center justify-center shrink-0 shadow-xs">
                {getInitials(user.name)}
              </div>
              <div className="hidden xl:block text-left leading-tight">
                <p className="text-[13.5px] font-bold text-[#0F1E36] max-w-[160px] truncate">{user.name}</p>
                <p className="text-[11.5px] text-slate-500 max-w-[160px] truncate">{user.email}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-slate-600 hover:text-red-700 bg-white hover:bg-red-50 border border-[#DCE5E1] hover:border-red-200 px-3.5 py-2 rounded-lg transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full min-w-0 p-4 sm:p-6 lg:p-7 max-w-[1480px] mx-auto">
          {renderPage()}
        </main>

        {/* Sticky Constant Application Footer */}
        <footer className="sticky bottom-0 z-10 w-full border-t border-[#DCE5E1] bg-white/95 backdrop-blur-md px-4 sm:px-6 lg:px-8 py-2.5 shadow-[0_-2px_10px_-4px_rgba(15,30,54,0.06)] print-hide">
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
      {confirmState && <ConfirmDialog {...confirmState} />}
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
