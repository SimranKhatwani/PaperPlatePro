import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  LayoutDashboard,
  Database,
  ShoppingCart,
  Boxes,
  Factory,
  FileSpreadsheet,
  Wallet,
  BarChart3,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Search,
  Bell,
  AlertTriangle,
  ClipboardCheck,
  ReceiptIndianRupee,
  ShieldAlert,
} from 'lucide-react';
import { ErpProvider, useErp } from './context/ErpContext.jsx';
import { BrandMark, ConfirmDialog, ToastStack } from './components/ui/Primitives.jsx';
import { InvoicePreviewModal } from './components/invoices/InvoicePreviewModal.jsx';
import { DashboardPage } from './components/modules/DashboardPage.jsx';
import { MastersPage } from './components/modules/MastersPage.jsx';
import { PurchasesPage } from './components/modules/PurchasesPage.jsx';
import { InventoryPage } from './components/modules/InventoryPage.jsx';
import { ProductionPage } from './components/modules/ProductionPage.jsx';
import { SalesPage } from './components/modules/SalesPage.jsx';
import { PaymentsPage } from './components/modules/PaymentsPage.jsx';
import { ReportsPage } from './components/modules/ReportsPage.jsx';
import { formatINR, formatQty } from './utils/calculations.js';

// EXACTLY the 8 requested navigation groups, styled to fill the sidebar cleanly
const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', hint: 'KPIs & analytics', icon: LayoutDashboard },
  { id: 'masters', label: 'Masters', hint: 'Products & parties', icon: Database },
  { id: 'purchases', label: 'Purchases', hint: 'Bills & returns', icon: ShoppingCart },
  { id: 'inventory', label: 'Inventory', hint: 'Stock & ledger', icon: Boxes },
  { id: 'production', label: 'Production & Packing', hint: 'BOM, QC & packing', icon: Factory },
  { id: 'sales', label: 'Sales & GST Billing', hint: 'Orders & invoices', icon: FileSpreadsheet },
  { id: 'payments', label: 'Payments & Expenses', hint: 'Receipts & ledgers', icon: Wallet },
  { id: 'reports', label: 'Reports & Administration', hint: 'GST, P&L & settings', icon: BarChart3 },
];

function ErpShell() {
  const { db, kpis, toasts, dismissToast, confirmState, openInvoicePreview, activeUser, setActiveUser, activeRoleObj, can } = useErp();
  const [activePage, setActivePage] = useState('dashboard');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const searchRef = useRef(null);
  const notifRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) setSearchFocused(false);
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => can(item.id, 'view')),
    [can]
  );

  const searchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    const results = [];
    if (can('sales', 'view')) {
      db.salesInvoices
        .filter((i) => i.number.toLowerCase().includes(q) || i.customerName.toLowerCase().includes(q))
        .slice(0, 4)
        .forEach((i) =>
          results.push({
            id: i.id,
            type: 'Invoice',
            title: i.number,
            sub: `${i.customerName} · ${formatINR(i.grandTotal, false)}`,
            action: () => openInvoicePreview(i.id, false),
          })
        );
    }
    if (can('masters', 'view')) {
      db.finishedProducts
        .filter((p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
        .slice(0, 3)
        .forEach((p) =>
          results.push({
            id: p.id,
            type: 'Product',
            title: p.name,
            sub: `${p.sku} · ${formatQty(p.packedStock, p.packUnit)}`,
            action: () => setActivePage('masters'),
          })
        );
      db.customers
        .filter((c) => c.name.toLowerCase().includes(q) || (c.gstin || '').toLowerCase().includes(q))
        .slice(0, 3)
        .forEach((c) =>
          results.push({
            id: c.id,
            type: 'Customer',
            title: c.name,
            sub: `${c.state} · ${c.phone}`,
            action: () => setActivePage('masters'),
          })
        );
    }
    if (can('production', 'view')) {
      db.productionBatches
        .filter((b) => b.batchNo.toLowerCase().includes(q) || b.productName.toLowerCase().includes(q))
        .slice(0, 3)
        .forEach((b) =>
          results.push({
            id: b.id,
            type: 'Batch',
            title: b.batchNo,
            sub: `${b.productName} · ${b.status}`,
            action: () => setActivePage('production'),
          })
        );
    }
    return results;
  }, [globalQuery, db, openInvoicePreview, can]);

  const notifications = useMemo(() => {
    const items = [];
    if (can('inventory', 'view')) {
      kpis.lowStockRaw.slice(0, 3).forEach((m) =>
        items.push({
          id: `low-${m.id}`,
          icon: 'alert',
          title: `Low stock: ${m.name}`,
          sub: `${formatQty(m.stock, m.unit)} remaining (min ${m.minStock})`,
          target: 'inventory',
        })
      );
      kpis.lowStockFG.slice(0, 2).forEach((p) =>
        items.push({
          id: `low-fg-${p.id}`,
          icon: 'alert',
          title: `Low finished stock: ${p.name}`,
          sub: `${formatQty(p.packedStock, p.packUnit)} left (min ${p.minStock})`,
          target: 'inventory',
        })
      );
    }
    if (can('production', 'view')) {
      db.productionBatches
        .filter((b) => b.status === 'QC Pending')
        .forEach((b) =>
          items.push({
            id: `qc-${b.id}`,
            icon: 'qc',
            title: `QC inspection pending: ${b.batchNo}`,
            sub: `${b.productName} (${formatQty(b.producedQty, 'Pcs')})`,
            target: 'production',
          })
        );
    }
    if (can('payments', 'view')) {
      db.salesInvoices
        .filter((i) => i.status !== 'Cancelled' && i.grandTotal - (i.paidAmount || 0) > 0)
        .slice(0, 2)
        .forEach((i) =>
          items.push({
            id: `due-${i.id}`,
            icon: 'pay',
            title: `Receivable pending: ${i.number}`,
            sub: `${i.customerName} · Due ${formatINR(i.grandTotal - (i.paidAmount || 0), false)}`,
            target: 'payments',
          })
        );
    }
    return items;
  }, [kpis, db.productionBatches, db.salesInvoices, can]);

  const currentNav = NAV_ITEMS.find((n) => n.id === activePage) || NAV_ITEMS[0];
  const hasPageAccess = can(activePage, 'view');

  const handleNavigate = (id) => {
    setActivePage(id);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex bg-[#F4F6F8] text-[#0F1E36]">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#0F1E36]/40 lg:hidden print-hide"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Full-Height Balanced Sidebar */}
      <aside
        className={`print-hide fixed lg:sticky top-0 left-0 z-40 h-screen bg-white border-r border-[#E2E7EE] flex flex-col transition-all duration-200 ${
          collapsed ? 'lg:w-[78px]' : 'lg:w-[278px]'
        } ${mobileOpen ? 'translate-x-0 w-[280px]' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand */}
        <div className="h-[68px] border-b border-[#E2E7EE] flex items-center justify-between px-4 shrink-0">
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className={`flex items-center gap-3 min-w-0 cursor-pointer ${collapsed && !mobileOpen ? 'mx-auto' : ''}`}
          >
            <BrandMark size={34} />
            {(!collapsed || mobileOpen) && (
              <div className="text-left min-w-0">
                <span className="block text-[17px] font-bold tracking-tight text-[#0F1E36] leading-tight whitespace-nowrap truncate">
                  PaperFlow ERP
                </span>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded text-slate-500 hover:bg-slate-100 cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links (ONLY 8 Groups — evenly fills vertical height when all visible) */}
        <nav
          className={`flex-1 overflow-y-auto px-3 py-4 flex flex-col ${
            visibleNavItems.length < NAV_ITEMS.length
              ? 'justify-start gap-2'
              : collapsed && !mobileOpen
              ? 'justify-between gap-2'
              : 'justify-between gap-1.5'
          }`}
          aria-label="Main navigation"
        >
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center rounded-lg transition-colors cursor-pointer ${
                  collapsed && !mobileOpen
                    ? 'justify-center p-3'
                    : 'gap-3.5 px-3.5 py-2.5 text-left'
                } ${
                  isActive
                    ? 'bg-[#EEF5F2] text-[#174236] border border-[#CFE2DA]'
                    : 'text-slate-700 hover:bg-[#F5F7FA] hover:text-[#0F1E36] border border-transparent'
                }`}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 ${
                    isActive ? 'text-[#2F6F5E]' : 'text-slate-400'
                  }`}
                />
                {(!collapsed || mobileOpen) && (
                  <div className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-semibold leading-snug whitespace-nowrap truncate">
                      {item.label}
                    </span>
                    <span
                      className={`block text-[12px] leading-tight mt-0.5 truncate ${
                        isActive ? 'text-[#2F6F5E]' : 'text-slate-400'
                      }`}
                    >
                      {item.hint}
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </nav>

        {/* Business Footer + Collapse Toggle */}
        <div className="border-t border-[#E2E7EE] bg-[#FAFBFD] p-3.5 hidden lg:flex items-center justify-between gap-2 shrink-0">
          {!collapsed && (
            <div className="min-w-0 pl-1">
              <p className="text-[13px] font-semibold text-[#0F1E36] truncate">
                {db.business.name}
              </p>
              <p className="text-[12px] text-slate-500 truncate">
                {db.business.city} &middot; FY {db.business.financialYear}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className={`p-2 rounded-md text-slate-500 hover:text-[#0F1E36] hover:bg-slate-200/70 cursor-pointer shrink-0 ${
              collapsed ? 'mx-auto' : ''
            }`}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="print-hide sticky top-0 z-20 h-[68px] bg-white/95 backdrop-blur-xs border-b border-[#E2E7EE] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 truncate">
              <span className="hidden sm:inline">{db.business.name}</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-semibold text-[#0F1E36] truncate">{currentNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Functional Global Search */}
            <div ref={searchRef} className="relative hidden md:block w-72 lg:w-84">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={globalQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Search invoices, products, parties..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#F4F6F8] border border-transparent rounded-md text-[#0F1E36] placeholder:text-slate-400 focus:bg-white focus:border-[#2F6F5E] focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/20"
              />
              {searchFocused && globalQuery.trim() && (
                <div className="absolute right-0 mt-1.5 w-full bg-white border border-[#E2E7EE] rounded-lg shadow-lg overflow-hidden z-30">
                  {searchResults.length === 0 ? (
                    <p className="px-3 py-4 text-sm text-slate-500 text-center">No matching records</p>
                  ) : (
                    searchResults.map((res) => (
                      <button
                        key={`${res.type}-${res.id}`}
                        type="button"
                        onClick={() => {
                          res.action();
                          setSearchFocused(false);
                          setGlobalQuery('');
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-[#F8FAFC] border-b border-[#EEF2F6] last:border-0 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#0F1E36] truncate">{res.title}</p>
                          <p className="text-xs text-slate-500 truncate">{res.sub}</p>
                        </div>
                        <span className="text-xs font-medium text-[#2F6F5E] shrink-0">{res.type}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Functional Notifications Dropdown */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-md text-slate-600 hover:text-[#0F1E36] hover:bg-slate-100 cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-5 h-5" />
                {notifications.length > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-[16px] px-0.5 rounded-full bg-amber-600 text-white text-[10px] font-bold flex items-center justify-center leading-none">
                    {notifications.length > 9 ? '9+' : notifications.length}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-88 bg-white border border-[#E2E7EE] rounded-lg shadow-xl overflow-hidden z-30">
                  <div className="px-4 py-3 border-b border-[#E2E7EE] flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#0F1E36]">Action Alerts</span>
                    <span className="text-xs text-slate-500 tabular-nums">{notifications.length} items</span>
                  </div>
                  <div className="max-h-88 overflow-y-auto divide-y divide-[#EEF2F6]">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-sm text-slate-500 text-center">Everything is up to date.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            handleNavigate(n.target);
                            setNotifOpen(false);
                          }}
                          className="w-full px-4 py-3 text-left hover:bg-[#F8FAFC] flex items-start gap-3 cursor-pointer"
                        >
                          {n.icon === 'alert' ? (
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          ) : n.icon === 'qc' ? (
                            <ClipboardCheck className="w-4 h-4 text-[#2F6F5E] shrink-0 mt-0.5" />
                          ) : (
                            <ReceiptIndianRupee className="w-4 h-4 text-[#0F1E36] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#0F1E36] leading-snug">{n.title}</p>
                            <p className="text-xs text-slate-500 mt-0.5">{n.sub}</p>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Active User Switcher */}
            <select
              value={activeUser}
              onChange={(e) => setActiveUser(e.target.value)}
              aria-label="Active user"
              className="hidden sm:block text-sm font-medium bg-[#F8FAFC] border border-[#DCE3EC] rounded-md px-3 py-2 text-[#0F1E36] focus:outline-none focus:border-[#2F6F5E] cursor-pointer"
            >
              {db.users.map((u) => (
                <option key={u.id} value={u.name}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 p-5 sm:p-7 max-w-[1440px] w-full mx-auto">
          {!hasPageAccess ? (
            <div className="bg-white border border-[#E2E7EE] rounded-lg p-10 max-w-lg mx-auto mt-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-6 h-6 text-amber-700" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-bold text-[#0F1E36]">Access Restricted</h2>
                <p className="text-[14px] text-slate-600 leading-relaxed">
                  The <span className="font-semibold text-[#0F1E36]">{activeRoleObj?.name}</span> role does not have permission to view{' '}
                  <span className="font-semibold text-[#0F1E36]">{currentNav.label}</span>.
                </p>
              </div>
              {visibleNavItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleNavigate(visibleNavItems[0].id)}
                  className="inline-flex items-center justify-center px-4 py-2 rounded-md bg-[#0F1E36] text-white text-sm font-medium hover:bg-[#182C4A] cursor-pointer"
                >
                  Go to {visibleNavItems[0].label}
                </button>
              )}
            </div>
          ) : (
            <>
              {activePage === 'dashboard' && <DashboardPage onNavigate={handleNavigate} />}
              {activePage === 'masters' && <MastersPage />}
              {activePage === 'purchases' && <PurchasesPage />}
              {activePage === 'inventory' && <InventoryPage onNavigate={handleNavigate} />}
              {activePage === 'production' && <ProductionPage />}
              {activePage === 'sales' && <SalesPage />}
              {activePage === 'payments' && <PaymentsPage />}
              {activePage === 'reports' && <ReportsPage />}
            </>
          )}
        </main>
      </div>

      {/* Global Invoice PDF / Print Preview Modal */}
      <InvoicePreviewModal />

      {/* Global Confirm Dialog & Toast Notifications */}
      <ConfirmDialog state={confirmState} />
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <ErpProvider>
      <ErpShell />
    </ErpProvider>
  );
}
