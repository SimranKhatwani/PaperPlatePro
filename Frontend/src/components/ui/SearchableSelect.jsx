/**
 * @file Reusable searchable dropdown component styled for PaperFlow ERP.
 * Supports live text filtering, keyboard Escape close, click-outside close, and clear action.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

export function SearchableSelect({
  options = [],
  value = '',
  onChange,
  placeholder = 'Select an option...',
  searchPlaceholder = 'Search...',
  disabled = false,
  required = false,
  clearable = false,
  className = '',
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef(null);
  const searchRef = useRef(null);

  const normalized = useMemo(
    () =>
      options.map((opt) =>
        typeof opt === 'object' && opt !== null
          ? { value: String(opt.value ?? ''), label: String(opt.label ?? opt.value ?? ''), sub: opt.sub || '' }
          : { value: String(opt), label: String(opt), sub: '' }
      ),
    [options]
  );

  const selected = useMemo(
    () => normalized.find((o) => o.value === String(value ?? '')) || null,
    [normalized, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalized;
    return normalized.filter(
      (o) => o.label.toLowerCase().includes(q) || o.sub.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)
    );
  }, [normalized, query]);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => searchRef.current?.focus(), 0);
    const onClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className={`relative w-full ${className}`}>
      {required && (
        <input
          tabIndex={-1}
          value={value || ''}
          onChange={() => {}}
          required
          className="sr-only"
          aria-hidden="true"
        />
      )}
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setQuery('');
          setOpen((prev) => !prev);
        }}
        className="w-full px-3.5 py-2.5 text-[14.5px] bg-white border border-[#CED9D4] rounded-lg text-left flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-[#2F6F5E]/25 focus:border-[#2F6F5E] disabled:bg-slate-50 disabled:text-slate-500 cursor-pointer transition-colors"
      >
        <span className={`truncate ${selected ? 'text-[#0F1E36] font-medium' : 'text-slate-400'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {clearable && selected && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.stopPropagation();
                  onChange('');
                }
              }}
              className="p-0.5 rounded text-slate-400 hover:text-red-600"
              aria-label="Clear selection"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 z-50 bg-white border border-[#DCE5E1] rounded-xl shadow-xl overflow-hidden">
          <div className="p-2 border-b border-[#EDF2F0] bg-[#F8FBFA]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-2.5 py-1.5 text-[13px] bg-white border border-[#D4DFDA] rounded-lg text-[#0F1E36] placeholder:text-slate-400 focus:outline-none focus:border-[#2F6F5E]"
              />
            </div>
          </div>
          <div className="max-h-[220px] overflow-y-auto no-scrollbar divide-y divide-[#F3F6F5]">
            {filtered.length === 0 ? (
              <p className="px-3 py-4 text-center text-[12.5px] text-slate-400">No matching options</p>
            ) : (
              filtered.map((opt) => {
                const active = opt.value === String(value ?? '');
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 text-[13.5px] cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#E6F2EC] text-[#174236] font-bold'
                        : 'text-[#0F1E36] hover:bg-[#F5F9F7]'
                    }`}
                  >
                    <p className="truncate">{opt.label}</p>
                    {opt.sub && <p className="text-[11px] text-slate-500 truncate">{opt.sub}</p>}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
