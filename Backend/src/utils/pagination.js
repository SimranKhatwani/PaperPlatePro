/**
 * @file Shared pagination, safe regex escaping, Decimal128 conversion, and rounding helpers.
 */
export const parsePagination = (query = {}, defaultSort = '-createdAt') => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const sortRaw = typeof query.sort === 'string' && query.sort.trim()
    ? query.sort.trim()
    : defaultSort;
  const sortOrder = sortRaw.startsWith('-') ? -1 : 1;
  const sortField = sortRaw.replace(/^-/, '');
  const safeSortField = /^[a-zA-Z0-9_]+$/.test(sortField) ? sortField : 'createdAt';
  const sort = { [safeSortField]: sortOrder };

  return { page, limit, skip, sort };
};

export const buildPaginatedResult = (items, total, { page, limit }) => ({
  items,
  pagination: {
    total,
    page,
    limit,
    total_pages: Math.ceil(total / limit) || 1,
  },
});

export const toNumber = (value) => {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  return Number(value.toString()) || 0;
};

export const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
export const round3 = (value) => Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;

export const escapeRegex = (str) =>
  String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
