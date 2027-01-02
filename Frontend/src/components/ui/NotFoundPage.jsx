/**
 * @file Full-page custom 404 Not Found screen for invalid URLs in PaperFlow ERP.
 */
import React from 'react';
import { ArrowLeft, Compass } from 'lucide-react';
import { BrandMark, Button } from './Primitives.jsx';

export function NotFoundPage() {
  return (
    <div className="min-h-screen w-full bg-[#F3F6F5] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#DCE5E1] rounded-2xl p-8 sm:p-10 text-center shadow-[0_10px_36px_-18px_rgba(23,66,54,0.22)]">
        <div className="flex items-center justify-center gap-2 mb-6">
          <BrandMark size={34} />
          <span className="text-[17px] font-extrabold text-[#174236] tracking-tight">PaperFlow ERP</span>
        </div>

        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#EEF6F3] border border-[#C6E2D6] flex items-center justify-center mb-4">
          <Compass className="w-8 h-8 text-[#174236]" />
        </div>

        <p className="text-[56px] font-black leading-none text-[#174236] tabular-nums">404</p>
        <h1 className="text-[22px] font-extrabold text-[#0F1E36] mt-2">Page Not Found</h1>
        <p className="text-[14px] text-slate-500 mt-1.5 leading-relaxed">
          The page you are looking for does not exist or may have been moved.
        </p>

        <div className="mt-6 flex justify-center">
          <Button variant="primary" size="sm" onClick={() => window.history.back()}>
            <ArrowLeft className="w-4 h-4" />
            Go Back
          </Button>
        </div>
      </div>
    </div>
  );
}
