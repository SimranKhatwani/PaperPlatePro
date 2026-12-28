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

const NAV_ITEMS = [
  { id: 'dashboard', path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, perms: ['dashboard:view'] },
  { id: 'master-data', path: '/master-data', label: 'Master Data', icon: Database, perms: ['customers:read', 'suppliers:read', 'raw_materials:read', 'finished_goods:read'] },
  { id: 'purchase', path: '/purchase', label: 'Purchase', icon: ShoppingCart, perms: ['purchase_orders:read', 'grn:read'] },
  { id: 'qc', path: '/qc', label: 'Quality Control (QC)', icon: ShieldCheck, perms: ['qc:read', 'qc:inspect'] },
  { id: 'inventory', path: '/inventory', label: 'Inventory & Stock', icon: Boxes, perms: ['inventory:view', 'roll_traceability:view'] },
  { id: 'sales', path: '/sales', label: 'Sales & Billing', icon: FileSpreadsheet, perms: ['sales_orders:read', 'invoices:read'] },
  { id: 'production', path: '/production', label: 'Production', icon: Factory, perms: ['work_orders:read', 'production:read', 'packaging:read'] },
  { id: 'dispatch', path: '/dispatch', label: 'Delivery & Dispatch', icon: Truck, perms: ['dispatch:read', 'delivery:read'] },
  { id: 'returns', path: '/returns', label: 'Returns', icon: Undo2, perms: ['returns:read'] },
  { id: 'financial-adjustments', path: '/financial-adjustments', label: 'Financial Adjustments', icon: Scale, perms: ['financial_adjustments:read'] },
  { id: 'reports', path: '/reports', label: 'Reports & Administration', icon: BarChart3, perms: ['reports:view', 'audit_logs:view', 'settings:manage'] },
  { id: 'users', path: '/users', label: 'User & Permissions', icon: Users, perms: ['users:read', 'branches:manage'] },
];

const resolvePageFromUrl = () => {
  const clean = window.location.pathname.replace(/\/+$/, '') || '/dashboard';
  const found = NAV_ITEMS.find((n) => n.path === clean);
  return found ? found.id : 'dashboard';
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

  const visibleNav = useMemo(() => NAV_ITEMS.filter((item) => canAny(item.perms)), [canAny]);

  const navigate = (id) => {
    const target = NAV_ITEMS.find((n) => n.id === id) || NAV_ITEMS[0];
    setActivePage(target.id);
    window.history.pushState(null, '', target.path);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-[#F4F6F8] text-sm text-slate-600">Loading PaperFlow ERP...</div>;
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

  return (
    <div className="min-h-screen flex bg-[#F4F6F8] text-[#0F1E36]">
      {mobileOpen && (
        <div className="fixed inset-0 z-30 bg-[#0F1E36]/40 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen bg-white border-r border-[#E2E7EE] flex flex-col transition-all duration-200 ${
          collapsed ? 'lg:w-[74px]' : 'lg:w-[264px]'
        } ${mobileOpen ? 'translate-x-0 w-[268px]' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="h-[64px] border-b border-[#E2E7EE] flex items-center justify-between px-4 shrink-0">
          <button type="button" onClick={() => navigate('dashboard')} className={`flex items-center gap-2.5 cursor-pointer ${collapsed && !mobileOpen ? 'mx-auto' : ''}`}>
            <BrandMark size={30} />
            {(!collapsed || mobileOpen) && <span className="text-[16px] font-bold text-[#0F1E36] truncate">PaperFlow ERP</span>}
          </button>
          <button type="button" onClick={() => setMobileOpen(false)} className="lg:hidden p-1.5 rounded text-slate-500 hover:bg-slate-100 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1" aria-label="Main navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center rounded-lg transition-colors cursor-pointer ${
                  collapsed && !mobileOpen ? 'justify-center p-2.5' : 'gap-3 px-3 py-2 text-left'
                } ${
                  isActive
                    ? 'bg-[#EEF5F2] text-[#174236] border border-[#CFE2DA]'
                    : 'text-slate-700 hover:bg-[#F5F7FA] hover:text-[#0F1E36] border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#2F6F5E]' : 'text-slate-400'}`} />
                {(!collapsed || mobileOpen) && <span className="text-[13.5px] font-medium truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#E2E7EE] p-3 hidden lg:flex items-center justify-between gap-2 shrink-0">
          {!collapsed && <p className="text-xs font-medium text-slate-600 truncate pl-1">{tenant?.business_name}</p>}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded text-slate-500 hover:bg-slate-100 cursor-pointer mx-auto lg:mx-0"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-[64px] bg-white/95 backdrop-blur-xs border-b border-[#E2E7EE] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setMobileOpen(true)} className="lg:hidden p-2 -ml-2 rounded text-slate-600 hover:bg-slate-100 cursor-pointer">
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-semibold text-[#0F1E36] truncate">{currentNav.label}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {branches.length > 0 && (
              <select
                value={activeBranchId}
                onChange={(e) => setActiveBranchId(e.target.value)}
                className="text-xs bg-[#F4F6F8] border border-[#E2E7EE] rounded-md px-2.5 py-1.5 text-[#0F1E36]"
              >
                {branches.map((b) => (
                  <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>
                ))}
              </select>
            )}
            <span className="hidden sm:inline text-xs text-slate-600">{user.name}</span>
            <button
              type="button"
              onClick={logout}
              className="flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-red-600 px-2.5 py-1.5 rounded hover:bg-red-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Logout
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto">
          {renderPage()}
        </main>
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
