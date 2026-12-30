/**
 * @file Generates prefixed uppercase hexadecimal string IDs for ERD primary keys (e.g., USR_..., PO_...).
 */
import crypto from 'crypto';

export const generateId = (prefix) => {
  const safePrefix = String(prefix).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${safePrefix}-${randomPart}`;
};
