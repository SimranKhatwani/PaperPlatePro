/**
 * @file Shared premium split-screen authentication layout for PaperFlow ERP.
 * Left: dark navy gradient branding panel with subtle teal glow & 3 feature cards.
 * Right: clean white login panel with Requin Solutions attribution footer.
 */
import React from 'react';

export function AuthSplitLayout({
  brandIcon,
  brandName = 'PaperFlow ERP',
  brandLabel,
  panelBadge,
  headline,
  description,
  features = [],
  footerLeft,
  footerRight,
  children,
}) {
  const companyUrl = (import.meta.env.VITE_COMPANY_WEBSITE_URL || '').trim();

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-white overflow-x-hidden">
      {/* Left Branding Panel — balanced mid-deep PaperFlow green gradient */}
      <section className="relative flex flex-col justify-between bg-gradient-to-br from-[#1B4A3E] via-[#266051] to-[#367A68] text-white p-6 sm:p-10 lg:p-12 xl:p-14 overflow-hidden">
        {/* Layered radial gradient depth */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-[28rem] h-[28rem] rounded-full bg-[#64B09A]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-20 w-96 h-96 rounded-full bg-[#13382E]/45 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(255,255,255,0.08),transparent_55%)]"
        />

        {/* Brand mark */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center text-white shrink-0 backdrop-blur-xs">
            {brandIcon}
          </div>
          <div>
            <p className="text-base font-bold tracking-tight text-white leading-tight">{brandName}</p>
            {brandLabel && (
              <p className="text-[11px] font-semibold tracking-[0.12em] uppercase text-[#CFEAE2] mt-0.5">
                {brandLabel}
              </p>
            )}
          </div>
        </div>

        {/* Center copy & feature cards */}
        <div className="relative z-10 my-8 lg:my-0 max-w-lg">
          {panelBadge && (
            <span className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-semibold tracking-wide bg-white/12 text-[#E5F4EF] border border-white/20 mb-5 backdrop-blur-xs">
              {panelBadge}
            </span>
          )}

          <h1 className="text-2xl sm:text-3xl xl:text-[34px] font-bold tracking-tight leading-[1.2] text-white">
            {headline}
          </h1>

          <p className="mt-3.5 text-sm sm:text-[15px] leading-relaxed text-[#DDF0E9]">
            {description}
          </p>

          <div className="mt-6 lg:mt-8 space-y-3">
            {features.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="flex items-start gap-3.5 rounded-xl bg-white/[0.09] hover:bg-white/[0.14] border border-white/15 px-4 py-3.5 backdrop-blur-xs transition-colors"
                >
                  <div className="w-9 h-9 rounded-lg bg-white/15 border border-white/20 flex items-center justify-center text-[#E5F4EF] shrink-0 mt-0.5">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-white leading-snug">{feat.title}</h2>
                    <p className="text-xs leading-relaxed text-[#D5EAE3] mt-0.5">{feat.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom metadata strip */}
        <div className="relative z-10 hidden sm:flex items-center justify-between gap-4 pt-6 border-t border-white/15 text-[11px]">
          <span className="text-[#CDE5DC]">{footerLeft}</span>
          <span className="font-mono font-semibold tracking-wider text-white">{footerRight}</span>
        </div>
      </section>

      {/* Right Login Panel */}
      <section className="flex flex-col justify-between bg-[#F4F6F8] px-6 py-8 sm:px-10 sm:py-12 lg:px-14 xl:px-20">
        <div className="hidden lg:block" aria-hidden="true" />

        <div className="w-full max-w-[420px] mx-auto my-auto bg-white border border-[#E2E7EE] rounded-2xl shadow-sm p-6 sm:p-8">
          {children}
        </div>

        {/* Footer — ONLY "Requin Solutions Pvt. Ltd." is clickable */}
        <footer className="pt-6 mt-6 text-center text-xs text-slate-500">
          Designed &amp; Developed by{' '}
          <span className="text-rose-500" aria-label="love">♥</span>{' '}
          <a
            href={companyUrl || '#'}
            target={companyUrl ? '_blank' : undefined}
            rel={companyUrl ? 'noopener noreferrer' : undefined}
            onClick={(e) => {
              if (!companyUrl) e.preventDefault();
            }}
            className="font-semibold text-[#0F1E36] underline decoration-slate-300 underline-offset-2 hover:text-[#2F6F5E] hover:decoration-[#2F6F5E] transition-colors"
            title={companyUrl ? 'Visit Requin Solutions Pvt. Ltd.' : 'Configure VITE_COMPANY_WEBSITE_URL in Frontend/.env'}
          >
            Requin Solutions Pvt. Ltd.
          </a>
        </footer>
      </section>
    </div>
  );
}
