/**
 * @file Idempotent Platform Super Admin seed script.
 * Reads credentials strictly from environment variables, hashes password with bcryptjs,
 * skips if account already exists, never overwrites existing passwords, and never logs secrets.
 */
import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'url';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { SuperAdmin } from '../models/SuperAdmin.model.js';
import { PlatformAuditLog } from '../models/PlatformAuditLog.model.js';
import { generateId } from '../utils/generateId.js';

export const seedSuperAdmin = async () => {
  if (process.env.SUPERADMIN_SEED_ENABLED !== 'true') {
    console.log('[SEED:SUPERADMIN] Skipped (set SUPERADMIN_SEED_ENABLED=true to run).');
    return null;
  }

  const name = (process.env.SUPERADMIN_NAME || '').trim();
  const email = (process.env.SUPERADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.SUPERADMIN_PASSWORD || '';

  if (!name || !email || !password) {
    throw new Error(
      'SUPERADMIN_NAME, SUPERADMIN_EMAIL, and SUPERADMIN_PASSWORD must be set in .env when SUPERADMIN_SEED_ENABLED=true.'
    );
  }
  if (password.length < 10) {
    throw new Error('SUPERADMIN_PASSWORD must be at least 10 characters long.');
  }

  const existing = await SuperAdmin.findOne({ email }).lean();
  if (existing) {
    console.log(`[SEED:SUPERADMIN] Super Admin already exists for ${email} (${existing.super_admin_id}) — skipped.`);
    return existing;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await SuperAdmin.create({
    super_admin_id: generateId('SA'),
    name,
    email,
    password_hash: passwordHash,
    status: 'ACTIVE',
  });

  await PlatformAuditLog.create({
    log_id: generateId('PAL'),
    actor_id: admin.super_admin_id,
    actor_email: admin.email,
    action: 'SEED_SUPERADMIN',
    target_type: 'SUPER_ADMIN',
    target_id: admin.super_admin_id,
    details: 'Initial platform Super Admin account created via seed script.',
  });

  console.log(`[SEED:SUPERADMIN] Created Super Admin: ${admin.super_admin_id} (${admin.email})`);
  return admin.toJSON();
};

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  connectDatabase()
    .then(seedSuperAdmin)
    .then(async () => {
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[SEED:SUPERADMIN] Failed:', err.message);
      await disconnectDatabase();
      process.exit(1);
    });
}
