/**
 * @file Shared live API data table + error/loading wrapper for ERP modules.
 */
import React from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from './Primitives.jsx';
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

  return (
    <div className="space-y-2">
      {loading && (
        <p className="text-xs text-slate-500 flex items-center gap-1.5">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Loading from backend...
        </p>
      )}
      <DataTable
        columns={columns}
        data={rows}
        searchPlaceholder={searchPlaceholder}
        emptyMessage={loading ? 'Loading...' : emptyTitle}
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
