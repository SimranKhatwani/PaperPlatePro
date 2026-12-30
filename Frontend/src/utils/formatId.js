/**
 * @file Human-readable short ID formatting helper for PaperFlow ERP.
 * Prefers official sequential codes (e.g., CUST-001, SUP-001, RM-001, FG-001)
 * and compresses long random backend IDs (e.g., LOC_A1B2C3D4E5F6 -> LOC-A1B2).
 */

export function shortId(id, preferredCode = '') {
  const code = String(preferredCode || '').trim();
  if (code) return code;
  const raw = String(id || '').trim();
  if (!raw) return '—';

  // Already a formatted document number like PO-2026-00001 or sequential code like CUST-001
  if (/^[A-Z0-9]+-\d{4}-\d+$/i.test(raw) || /^[A-Z]+-\d{1,4}$/i.test(raw)) {
    return raw.toUpperCase();
  }

  // Raw random ID like PREFIX_A1B2C3D4E5F6 or PREFIX-A1B2C3D4
  const match = raw.match(/^([A-Za-z0-9]+)[_-]([A-Za-z0-9]{5,})$/);
  if (match) {
    return `${match[1].toUpperCase()}-${match[2].slice(0, 4).toUpperCase()}`;
  }

  // Fallback for very long custom IDs (e.g. BRN_TNT01_MAIN_UNIT)
  if (raw.length > 14 && raw.includes('_')) {
    return raw.replace(/_/g, '-');
  }

  return raw;
}
