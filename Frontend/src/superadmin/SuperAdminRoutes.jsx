/**
 * @file Isolated routing controller for the Platform Super Admin portal (/sd/*).
 */
import React, { useEffect, useState } from 'react';
import { ToastStack } from '../components/ui/Primitives.jsx';
import { SuperAdminProvider, useSuperAdmin } from './SuperAdminContext.jsx';
import { SuperAdminLogin } from './SuperAdminLogin.jsx';
import { SuperAdminLayout } from './SuperAdminLayout.jsx';
import { SA_NAV_ITEMS } from './SuperAdminSidebar.jsx';
import { PlatformDashboard } from './modules/PlatformDashboard.jsx';
import { TenantManagement } from './modules/TenantManagement.jsx';
import { PlatformUsers } from './modules/PlatformUsers.jsx';
import { SaaSPlans } from './modules/SaaSPlans.jsx';
import { Subscriptions } from './modules/Subscriptions.jsx';
import { PlatformAuditLogs } from './modules/PlatformAuditLogs.jsx';

const resolvePage = () => {
  const clean = window.location.pathname.replace(/\/+$/, '');
  const match = SA_NAV_ITEMS.find((n) => n.path === clean);
  return match ? match.id : 'dashboard';
};

function SuperAdminShell() {
  const { admin, loading, logout, toasts, dismissToast } = useSuperAdmin();
  const [activePage, setActivePage] = useState(resolvePage);

  useEffect(() => {
    const onPopState = () => setActivePage(resolvePage());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Strict route protection: unauthenticated users on any /sd/* path are redirected to /sd
  useEffect(() => {
    if (loading) return;
    const clean = window.location.pathname.replace(/\/+$/, '');
    if (!admin && clean !== '/sd') {
      window.history.replaceState(null, '', '/sd');
    } else if (admin && clean === '/sd') {
      window.history.replaceState(null, '', '/sd/dashboard');
      setActivePage('dashboard');
    }
  }, [admin, loading]);

  const navigate = (id) => {
    const target = SA_NAV_ITEMS.find((n) => n.id === id) || SA_NAV_ITEMS[0];
    setActivePage(target.id);
    window.history.pushState(null, '', target.path);
  };

  const handleLoginSuccess = () => {
    window.history.replaceState(null, '', '/sd/dashboard');
    setActivePage('dashboard');
  };

  const handleLogout = async () => {
    await logout();
    window.history.replaceState(null, '', '/sd');
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-[#0B172A] text-slate-300 text-sm">Loading Super Admin Portal...</div>;
  }

  if (!admin) {
    return (
      <>
        <SuperAdminLogin onSuccess={handleLoginSuccess} />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const renderModule = () => {
    switch (activePage) {
      case 'dashboard': return <PlatformDashboard />;
      case 'tenants': return <TenantManagement />;
      case 'users': return <PlatformUsers />;
      case 'plans': return <SaaSPlans />;
      case 'subscriptions': return <Subscriptions />;
      case 'audit-logs': return <PlatformAuditLogs />;
      default: return <PlatformDashboard />;
    }
  };

  return (
    <>
      <SuperAdminLayout activePage={activePage} onNavigate={navigate} onLogout={handleLogout}>
        {renderModule()}
      </SuperAdminLayout>
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export function SuperAdminRoutes() {
  return (
    <SuperAdminProvider>
      <SuperAdminShell />
    </SuperAdminProvider>
  );
}
