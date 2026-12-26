import crypto from 'crypto';

export const generateId = (prefix) => {
  const safePrefix = String(prefix).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const randomPart = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `${safePrefix}_${randomPart}`;
};
