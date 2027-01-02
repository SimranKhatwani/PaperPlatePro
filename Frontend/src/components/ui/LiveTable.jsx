/**
 * @file Shared live API data table + error/loading wrapper for ERP modules.
 */
import React from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, CenteredLoader } from './Primitives.jsx';
import { DataTable } from './DataTable.jsx';

export function LiveTable({ columns, rows, loading, error, onRefresh, emptyTitle = 'No records found', searchPlaceholder = 'Search...' }) {
  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center justify-between gap-4">
        <p className="text-sm text-red-700">{error}</p>
        {onRefresh && (
          <Button variant="secondary" size="sm" onClick={onRefresh}>
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </Button>
        )}
      </div>
    );
  }

  if (loading && (!rows || rows.length === 0)) {
    return (
      <div className="bg-white border border-[#DCE5E1] rounded-xl shadow-[0_1px_3px_rgba(15,30,54,0.03)]">
        <CenteredLoader label="Loading..." minHeight="min-h-[260px]" />
      </div>
    );
  }

  return (
    <div className="relative">
      {loading && (
        <div className="absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/95 border border-[#DCE5E1] shadow-xs text-[11.5px] font-semibold text-[#174236]">
          <RefreshCw className="w-3 h-3 animate-spin" /> Loading...
        </div>
      )}
      <DataTable
        columns={columns}
        data={rows}
        searchPlaceholder={searchPlaceholder}
        emptyMessage={emptyTitle}
      />
    </div>
  );
}

export function extractItems(res) {
  if (!res) return [];
  const d = res.data;
  if (Array.isArray(d)) return d;
  if (d && Array.isArray(d.items)) return d.items;
  return [];
}
