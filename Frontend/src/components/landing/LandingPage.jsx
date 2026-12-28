/**
 * @file Public landing page for PaperFlow ERP (rendered at `/` before login).
 * Inspired by a clean editorial SaaS hero with an illustrative PaperFlow Workspace preview,
 * all 8 core features, exact 12 ERP modules, benefits, contact CTA, and Requin Solutions footer.
 */
import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Factory,
  FileSpreadsheet,
  LayoutDashboard,
  Mail,
  Menu,
  Scale,
  ScanBarcode,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import { BrandMark } from '../ui/Primitives.jsx';

const COMPANY_URL = (
  import.meta.env.VITE_COMPANY_WEBSITE_URL || 'https://www.requingroup.com'
).trim();

const FEATURES = [
  {
    icon: Boxes,
    title: 'Smart Inventory Management',
    description: 'Track raw materials, finished goods, branch stock locations, and immutable stock ledger entries in real time.',
  },
  {
    icon: ShoppingCart,
    title: 'Purchase & Supplier Management',
    description: 'Manage supplier records, draft-to-approved purchase orders, partial or full GRNs, and supplier outstandings.',
  },
  {
    icon: Factory,
    title: 'Production Planning & Tracking',
    description: 'Run work orders with locked BOM snapshots, issue materials, record production entries, and pack finished goods.',
  },
  {
    icon: ShieldCheck,
    title: 'Quality Control Management',
    description: 'Enforce separate inbound GRN and outbound production QC inspections with clear passed and rejected quantities.',
  },
  {
    icon: FileSpreadsheet,
    title: 'Sales & GST Billing',
    description: 'Create sales orders and generate GST invoices with automatic intra-state CGST/SGST and inter-state IGST calculation.',
  },
  {
    icon: ScanBarcode,
    title: 'Stock & Roll Traceability',
    description: 'Trace individual raw material rolls from GRN receipt through QC, transfers, consumption, and remaining weight.',
  },
  {
    icon: Truck,
    title: 'Delivery & Dispatch',
    description: 'Schedule vehicle dispatches linked to customer invoices and track delivery status in a dedicated delivery register.',
  },
  {
    icon: BarChart3,
    title: 'Financial Management & Reports',
    description: 'Control receipts, payments, returns, credit/debit adjustments, operational reports, and immutable audit logs.',
  },
];

const ERP_MODULES = [
  { num: '01', name: 'Dashboard', icon: LayoutDashboard },
  { num: '02', name: 'Master Data', icon: Database },
  { num: '03', name: 'Purchase', icon: ShoppingCart },
  { num: '04', name: 'Quality Control', icon: ShieldCheck },
  { num: '05', name: 'Inventory & Stock', icon: Boxes },
  { num: '06', name: 'Sales & Billing', icon: FileSpreadsheet },
  { num: '07', name: 'Production', icon: Factory },
  { num: '08', name: 'Delivery & Dispatch', icon: Truck },
  { num: '09', name: 'Returns', icon: Undo2 },
  { num: '10', name: 'Financial Adjustments', icon: Scale },
  { num: '11', name: 'Reports & Administration', icon: BarChart3 },
  { num: '12', name: 'User & Permissions', icon: Users },
];

const BENEFITS = [
  'Centralized manufacturing operations across one connected workspace',
  'Real-time stock visibility backed by an immutable stock ledger',
  'Clear work-order progress from raw material issue to packaging',
  'Inbound and outbound quality inspection with roll-level traceability',
  'GST-compliant billing workflows with automated tax split',
  'Strict tenant isolation, branch-level access, and role-based permissions',
  'Live business reports and server-side audit history',
];

const NAV_LINKS = [
  { label: 'Home', href: '#home' },
  { label: 'Features', href: '#features' },
  { label: 'Modules', href: '#modules' },
  { label: 'About', href: '#about' },
  { label: 'Contact', href: '#contact' },
];

function RequinLink() {
  return (
    <a
      href={COMPANY_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="font-semibold text-[#0F1E36] underline decoration-slate-300 underline-offset-2 hover:text-[#2F6F5E] hover:decoration-[#2F6F5E] transition-colors cursor-pointer"
      title="Visit Requin Solutions Pvt. Ltd."
    >
      Requin Solutions Pvt. Ltd.
    </a>
  );
}

export function LandingPage({ onSignIn }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const scrollTo = (href) => {
    setMobileMenuOpen(false);
    const el = document.querySelector(href);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div id="home" className="min-h-screen bg-[#FAFBF9] text-[#0F1E36] overflow-x-hidden">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-[#E2E7EE]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-[78px] flex items-center justify-between gap-4">
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              scrollTo('#home');
            }}
            className="flex items-center gap-3 shrink-0"
          >
            <BrandMark size={40} />
            <div>
              <span className="block text-[20px] font-bold tracking-tight text-[#0F1E36] leading-tight">
                PaperFlow ERP
              </span>
              <span className="block text-[11px] font-semibold tracking-[0.12em] uppercase text-[#2F6F5E]">
                Manufacturing Cloud
              </span>
            </div>
          </a>

          <nav className="hidden md:flex items-center gap-8" aria-label="Landing navigation">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  scrollTo(link.href);
                }}
                className="text-[15.5px] font-semibold text-slate-600 hover:text-[#174236] transition-colors"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              className="hidden sm:inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#174236] hover:bg-[#1E5143] text-white text-[15px] font-semibold shadow-xs transition-colors cursor-pointer"
            >
              Sign In
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label="Toggle navigation"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#E2E7EE] bg-white px-4 py-4 space-y-2">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  scrollTo(link.href);
                }}
                className="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-[#EEF5F2] hover:text-[#174236]"
              >
                {link.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onSignIn();
              }}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#174236] text-white text-sm font-semibold cursor-pointer"
            >
              Sign In <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </header>

      {/* Hero Section — fills full viewport cleanly below the 78px header */}
      <section className="relative overflow-hidden min-h-[calc(100vh-78px)] flex items-center">
        {/* Soft green atmospheric glow on top-right */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-[40rem] h-[40rem] rounded-full bg-[#2F6F5E]/12 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-10 -left-24 w-96 h-96 rounded-full bg-[#CFE2DA]/45 blur-3xl"
        />

        <div className="relative w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-14 py-10 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Copy */}
          <div className="lg:col-span-6">
            <span className="inline-flex items-center px-4 py-1.5 rounded-full bg-[#EEF5F2] border border-[#CFE2DA] text-xs font-semibold tracking-[0.09em] uppercase text-[#174236] shadow-2xs">
              One Platform · Multiple Branches · Paper Plate ERP
            </span>

            <h1 className="mt-5 text-[40px] sm:text-[50px] xl:text-[58px] font-extrabold tracking-[-0.03em] text-[#0F1E36] leading-[1.07]">
              Transform Your Paper Manufacturing Business with{' '}
              <span className="bg-gradient-to-r from-[#174236] via-[#266051] to-[#367A68] bg-clip-text text-transparent">
                Smart ERP
              </span>
            </h1>

            <p className="mt-5 text-[17px] sm:text-[18.5px] leading-[1.6] text-slate-600 max-w-2xl font-normal">
              Manage your entire manufacturing operation from procurement and inventory to
              production, quality control, sales and dispatch — all from one powerful platform.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => scrollTo('#contact')}
                className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full bg-gradient-to-r from-[#174236] to-[#2F6F5E] hover:from-[#102D25] hover:to-[#255A4C] text-white text-[15.5px] font-semibold shadow-md transition-all cursor-pointer"
              >
                Get Started
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollTo('#features')}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-white hover:bg-[#EEF5F2] border border-[#CFE2DA] text-[#174236] text-[15.5px] font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                Explore Features
              </button>
            </div>

            {/* Requin Solutions link right beneath CTAs (matching reference layout) */}
            <p className="mt-7 text-[14.5px] text-slate-600">
              Designed &amp; Developed by <span className="text-rose-500" aria-label="love">♥</span>{' '}
              <RequinLink />
            </p>
          </div>

          {/* Right Illustrative Workspace Preview */}
          <div className="lg:col-span-6 relative">
            <div className="bg-white rounded-2xl border border-[#E2E7EE] shadow-xl p-6 sm:p-7">
              {/* Preview Top Bar */}
              <div className="flex items-center justify-between gap-3 pb-5 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <BrandMark size={36} />
                  <div>
                    <p className="text-[15.5px] font-bold text-[#0F1E36] leading-tight">PaperFlow Workspace</p>
                    <p className="text-xs text-slate-500">Multi-Tenant Manufacturing Console</p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#EEF5F2] border border-[#CFE2DA] text-[11px] font-bold tracking-wider text-[#174236]">
                  12 MODULES
                </span>
              </div>

              {/* Preview Body */}
              <div className="mt-5 grid grid-cols-12 gap-5">
                <div className="col-span-4 space-y-2 hidden sm:block">
                  <div className="px-3.5 py-2.5 rounded-lg bg-[#174236] text-white text-[13px] font-semibold">Dashboard</div>
                  <div className="px-3.5 py-2.5 rounded-lg bg-[#EEF5F2] text-[#174236] text-[13px] font-medium">Master Data</div>
                  <div className="px-3.5 py-2.5 rounded-lg text-slate-500 text-[13px]">Purchase &amp; GRN</div>
                  <div className="px-3.5 py-2.5 rounded-lg text-slate-500 text-[13px]">Production &amp; QC</div>
                  <div className="px-3.5 py-2.5 rounded-lg text-slate-500 text-[13px]">Sales &amp; Billing</div>
                </div>

                <div className="col-span-12 sm:col-span-8 space-y-4">
                  <div className="rounded-xl bg-gradient-to-br from-[#1B4A3E] via-[#266051] to-[#367A68] text-white p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold tracking-wider uppercase text-[#CFEAE2]">
                          Plant Operations
                        </p>
                        <p className="text-lg font-bold leading-snug mt-1">
                          Unified Production, Stock &amp; GST Billing
                        </p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded bg-white/15 text-[11px] font-semibold shrink-0">
                        Live ERP
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <div className="rounded-lg bg-white/12 border border-white/15 p-3">
                        <p className="text-[11px] text-[#CFEAE2]">Material Flow</p>
                        <p className="text-[13px] font-semibold mt-0.5">PO → GRN → QC</p>
                      </div>
                      <div className="rounded-lg bg-white/12 border border-white/15 p-3">
                        <p className="text-[11px] text-[#CFEAE2]">Stock Engine</p>
                        <p className="text-[13px] font-semibold mt-0.5">Ledger Verified</p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-lg border border-[#E2E7EE] bg-[#F8FAFC] p-3 text-center">
                      <p className="text-[13px] font-bold text-[#0F1E36]">Roll Track</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">Weight &amp; Move</p>
                    </div>
                    <div className="rounded-lg border border-[#E2E7EE] bg-[#F8FAFC] p-3 text-center">
                      <p className="text-[13px] font-bold text-[#0F1E36]">GST Split</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">CGST/SGST/IGST</p>
                    </div>
                    <div className="rounded-lg border border-[#E2E7EE] bg-[#F8FAFC] p-3 text-center">
                      <p className="text-[13px] font-bold text-[#0F1E36]">RBAC</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">Branch Scoped</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Floating Pill */}
            <div className="mt-3 sm:mt-0 sm:absolute sm:-bottom-4 sm:right-6 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white border border-[#CFE2DA] shadow-md text-[13px] font-semibold text-[#174236]">
              <ClipboardCheck className="w-4 h-4 text-[#2F6F5E]" />
              Built for Multi-Branch Manufacturing Teams
            </div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="py-16 sm:py-20 bg-white border-t border-[#E2E7EE]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#2F6F5E]">Key Features</p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36]">
              Purpose-Built Capabilities for Paper Plate Manufacturing
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-slate-600">
              Every operational stage connected in a single multi-tenant, role-controlled platform.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="group rounded-xl border border-[#E2E7EE] bg-[#FAFBF9] hover:bg-white hover:border-[#CFE2DA] hover:shadow-md p-5 transition-all"
                >
                  <div className="w-10 h-10 rounded-lg bg-[#EEF5F2] border border-[#CFE2DA] flex items-center justify-center text-[#2F6F5E] group-hover:bg-[#174236] group-hover:text-white transition-colors">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="mt-4 text-sm font-bold text-[#0F1E36]">{feat.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{feat.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ERP Modules Section (Exact 12 Finalized Modules) */}
      <section id="modules" className="py-16 sm:py-20 bg-[#F4F6F8] border-t border-[#E2E7EE]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#2F6F5E]">ERP Modules</p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36]">
              12 Integrated Manufacturing Modules
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-slate-600">
              Cleanly organized modules covering every workflow from master records to financial reporting.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {ERP_MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.name}
                  className="flex items-center gap-3.5 rounded-xl bg-white border border-[#E2E7EE] hover:border-[#CFE2DA] px-4 py-4 shadow-2xs transition-colors"
                >
                  <div className="w-9 h-9 rounded-lg bg-[#EEF5F2] text-[#2F6F5E] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="block font-mono text-[10px] font-semibold text-[#2F6F5E]">{mod.num}</span>
                    <h3 className="text-sm font-semibold text-[#0F1E36] truncate">{mod.name}</h3>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Why PaperFlow ERP Section */}
      <section id="about" className="py-16 sm:py-20 bg-white border-t border-[#E2E7EE]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#2F6F5E]">Why PaperFlow ERP</p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36]">
              Built for Accuracy, Traceability &amp; Control
            </h2>
            <p className="mt-3 text-sm sm:text-base leading-relaxed text-slate-600">
              Replace disconnected spreadsheets with a structured ERP designed around real paper plate
              manufacturing workflows — from raw kraft rolls to GST-invoiced finished packs.
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {BENEFITS.map((benefit) => (
              <div
                key={benefit}
                className="flex items-start gap-2.5 rounded-xl bg-[#FAFBF9] border border-[#E2E7EE] p-4"
              >
                <CheckCircle2 className="w-4 h-4 text-[#2F6F5E] shrink-0 mt-0.5" />
                <p className="text-sm text-[#0F1E36] leading-snug">{benefit}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Contact / Closing CTA Section */}
      <section id="contact" className="py-16 sm:py-20 bg-gradient-to-br from-[#1B4A3E] via-[#266051] to-[#367A68] text-white">
        <div className="max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-2xl sm:text-4xl font-bold tracking-tight">
            Ready to Simplify Your Manufacturing Operations?
          </h2>
          <p className="mt-4 text-sm sm:text-base text-[#DDF0E9] max-w-2xl mx-auto">
            Bring your procurement, production, inventory and business operations together with PaperFlow ERP.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <a
              href={COMPANY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-white text-[#174236] hover:bg-[#EEF5F2] text-sm font-semibold shadow-sm transition-colors"
            >
              <Mail className="w-4 h-4" />
              Contact Us
            </a>
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-white/12 hover:bg-white/20 border border-white/25 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Sign In to Workspace
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-white border-t border-[#E2E7EE]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5">
            <div className="flex items-center gap-2.5">
              <BrandMark size={30} />
              <span className="text-base font-bold text-[#0F1E36]">PaperFlow ERP</span>
            </div>
            <p className="mt-3 text-sm text-slate-600 max-w-sm leading-relaxed">
              Multi-tenant paper plate manufacturing ERP connecting procurement, quality control,
              production, inventory, GST billing, dispatch and reporting.
            </p>
          </div>

          <div className="md:col-span-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F1E36] mb-3">Quick Links</h3>
            <ul className="space-y-2 text-sm text-slate-600">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    onClick={(e) => {
                      e.preventDefault();
                      scrollTo(link.href);
                    }}
                    className="hover:text-[#2F6F5E]"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F1E36] mb-3">Key Modules</h3>
            <ul className="grid grid-cols-2 gap-y-2 gap-x-4 text-sm text-slate-600">
              <li><a href="#modules" onClick={(e) => { e.preventDefault(); scrollTo('#modules'); }} className="hover:text-[#2F6F5E]">Master Data</a></li>
              <li><a href="#modules" onClick={(e) => { e.preventDefault(); scrollTo('#modules'); }} className="hover:text-[#2F6F5E]">Purchase &amp; GRN</a></li>
              <li><a href="#modules" onClick={(e) => { e.preventDefault(); scrollTo('#modules'); }} className="hover:text-[#2F6F5E]">Quality Control</a></li>
              <li><a href="#modules" onClick={(e) => { e.preventDefault(); scrollTo('#modules'); }} className="hover:text-[#2F6F5E]">Inventory &amp; Rolls</a></li>
              <li><a href="#modules" onClick={(e) => { e.preventDefault(); scrollTo('#modules'); }} className="hover:text-[#2F6F5E]">Production</a></li>
              <li><a href="#modules" onClick={(e) => { e.preventDefault(); scrollTo('#modules'); }} className="hover:text-[#2F6F5E]">Sales &amp; Billing</a></li>
            </ul>
          </div>
        </div>

        <div className="border-t border-[#E2E7EE] bg-[#FAFBF9]">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
            <p>&copy; {new Date().getFullYear()} PaperFlow ERP. All rights reserved.</p>
            <p>
              Designed &amp; Developed by <span className="text-rose-500" aria-label="love">♥</span>{' '}
              <RequinLink />
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
