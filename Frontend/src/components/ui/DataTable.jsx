/**
 * @file Reusable client-side searchable, filterable, sortable, and paginated table component.
 */
import React, { useMemo, useState, useEffect } from 'react';
import { Search, ArrowUpDown, ArrowUp, ArrowDown, ChevronLeft, ChevronRight, Inbox } from 'lucide-react';
import { Button } from './Primitives.jsx';

export function DataTable({
  columns,
  data = [],
  searchKeys = [],
  searchPlaceholder = 'Search records...',
  filters = [],
  pageSize = 10,
  emptyTitle = 'No matching records found',
  emptyDescription = 'Try adjusting your search or add a new entry to get started.',
  emptyAction = null,
  toolbarRight = null,
  initialSort = null,
}) {
  const [query, setQuery] = useState('');
  const [filterVals, setFilterVals] = useState({});
  const [sort, setSort] = useState(initialSort || { key: null, dir: 'asc' });
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [query, filterVals, data.length]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.filter((row) => {
      for (const f of filters) {
        const val = filterVals[f.key];
        if (val && val !== 'ALL') {
          if (typeof f.match === 'function') {
            if (!f.match(row, val)) return false;
          } else if (String(row[f.key] ?? '') !== String(val)) {
            return false;
          }
        }
      }
      if (!q) return true;
      if (searchKeys.length === 0) {
        return JSON.stringify(row).toLowerCase().includes(q);
      }
      return searchKeys.some((k) => String(row[k] ?? '').toLowerCase().includes(q));
    });
  }, [data, query, filterVals, filters, searchKeys]);

  const sorted = useMemo(() => {
    if (!sort.key) return filtered;
    const col = columns.find((c) => c.key === sort.key);
    return [...filtered].sort((a, b) => {
      const av = col?.sortValue ? col.sortValue(a) : a[sort.key];
      const bv = col?.sortValue ? col.sortValue(b) : b[sort.key];
      if (typeof av === 'number' && typeof bv === 'number') {
        return sort.dir === 'asc' ? av - bv : bv - av;
      }
      return sort.dir === 'asc'
        ? String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true })
        : String(bv ?? '').localeCompare(String(av ?? ''), undefined, { numeric: true });
    });
  }, [filtered, sort, columns]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (key) => {
    setSort((prev) => {
      if (prev.key !== key) return { key, dir: 'asc' };
      if (prev.dir === 'asc') return { key, dir: 'desc' };
      return { key: null, dir: 'asc' };
    });
  };

  return (
    <div className="bg-white border border-[#DCE5E1] rounded-xl shadow-[0_1px_3px_rgba(15,30,54,0.03)] overflow-hidden">
      {/* Toolbar */}
      <div className="px-3.5 sm:px-5 py-3 sm:py-4 border-b border-[#E6ECE9] flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 flex-1 min-w-0">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full pl-10 pr-3.5 py-2.5 text-[14px] bg-[#F6F9F8] border border-[#D4DFDA] rounded-lg text-[#0F1E36] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#2F6F5E] focus:ring-2 focus:ring-[#2F6F5E]/20 transition-colors"
            />
          </div>
          {filters.map((f) => (
            <select
              key={f.key}
              value={filterVals[f.key] || 'ALL'}
              onChange={(e) => setFilterVals((prev) => ({ ...prev, [f.key]: e.target.value }))}
              className="w-full sm:w-auto px-3.5 py-2.5 text-[14px] bg-white border border-[#D4DFDA] rounded-lg text-slate-700 focus:outline-none focus:border-[#2F6F5E] cursor-pointer"
              aria-label={f.label}
            >
              <option value="ALL">All {f.label}</option>
              {f.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          ))}
        </div>
        {toolbarRight && <div className="flex items-center gap-2 shrink-0">{toolbarRight}</div>}
      </div>

      {/* Table */}
      <div className="overflow-x-auto no-scrollbar">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#F5F9F7] border-b border-[#DCE5E1]">
              {columns.map((col) => {
                const isSorted = sort.key === col.key;
                const align = col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                return (
                  <th
                    key={col.key}
                    className={`px-3 py-3 text-[11.5px] font-bold uppercase tracking-wider text-slate-500 whitespace-nowrap ${align} ${col.className || ''}`}
                  >
                    {col.sortable !== false && col.key !== 'actions' ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={`inline-flex items-center gap-1.5 hover:text-[#174236] cursor-pointer ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span>{col.label}</span>
                        {isSorted ? (
                          sort.dir === 'asc' ? (
                            <ArrowUp className="w-3.5 h-3.5 text-[#2F6F5E]" />
                          ) : (
                            <ArrowDown className="w-3.5 h-3.5 text-[#2F6F5E]" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3.5 h-3.5 text-slate-300" />
                        )}
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EDF2F0]">
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-5 py-14 text-center">
                  <div className="inline-flex flex-col items-center max-w-sm">
                    <div className="w-12 h-12 rounded-xl bg-[#F0F5F3] text-[#5B7B6F] flex items-center justify-center mb-3">
                      <Inbox className="w-6 h-6" />
                    </div>
                    <p className="text-[16px] font-bold text-[#0F1E36]">{emptyTitle}</p>
                    <p className="text-[14px] text-slate-500 mt-1">{emptyDescription}</p>
                    {emptyAction && <div className="mt-4">{emptyAction}</div>}
                  </div>
                </td>
              </tr>
            ) : (
              pageRows.map((row, idx) => (
                <tr key={row.id || idx} className="hover:bg-[#F7FAF8] transition-colors">
                  {columns.map((col) => {
                    const align = col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left';
                    return (
                      <td
                        key={col.key}
                        className={`px-3 py-3 text-[13px] text-slate-700 align-middle ${align} ${col.cellClassName || ''}`}
                      >
                        {col.render ? col.render(row) : row[col.key] ?? '—'}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {sorted.length > 0 && (
        <div className="px-3.5 sm:px-5 py-3 border-t border-[#E6ECE9] bg-[#F8FBFA] flex flex-col sm:flex-row items-center justify-between gap-2.5 text-[13px] sm:text-[13.5px] text-slate-500">
          <span className="tabular-nums font-medium">
            Showing <span className="text-[#0F1E36] font-semibold">{(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, sorted.length)}</span> of <span className="text-[#0F1E36] font-semibold">{sorted.length}</span>
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="w-4 h-4" />
              Prev
            </Button>
            <span className="px-2.5 tabular-nums font-bold text-[#0F1E36]">
              {safePage} / {totalPages}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
