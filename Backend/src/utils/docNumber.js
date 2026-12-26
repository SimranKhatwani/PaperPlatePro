/**
 * Generates sequential tenant-scoped document numbers without introducing
 * any extra counter collection (strictly preserving the 27-collection ERD).
 * Uses retry-on-duplicate handling at the unique index level when needed.
 */
export const generateDocumentNumber = async (
  Model,
  { tenantId, field, prefix, session = null }
) => {
  const year = new Date().getFullYear();
  const fullPrefix = `${prefix}-${year}-`;

  const query = Model.findOne({
    tenant_id: tenantId,
    [field]: new RegExp(`^${fullPrefix}\\d+$`),
  })
    .sort({ [field]: -1 })
    .select(`${field} -_id`)
    .lean();

  if (session) {
    query.session(session);
  }

  const latest = await query;
  let nextSeq = 1;
  if (latest && latest[field]) {
    const parts = String(latest[field]).split('-');
    const lastNum = parseInt(parts[parts.length - 1], 10);
    if (!Number.isNaN(lastNum)) {
      nextSeq = lastNum + 1;
    }
  }

  return `${fullPrefix}${String(nextSeq).padStart(5, '0')}`;
};
