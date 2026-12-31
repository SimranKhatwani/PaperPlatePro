/**
 * @file MongoDB GridFS file storage utility for GRN Supplier Invoice Attachments (PDF / Images).
 *  - Uses built-in `mongoose.mongo.GridFSBucket` (zero extra npm dependencies, zero local disk writes)
 *  - Validates extension, MIME type, size (<= 10 MB), AND actual magic-byte file signatures
 *  - Isolates every file by `metadata.tenant_id` so tenants can never read each other's uploads
 *  - Preserves existing API metadata fields (`storage_key: "gridfs:<objectId>"`)
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { ApiError } from './ApiError.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LEGACY_UPLOAD_ROOT = path.resolve(__dirname, '../../uploads/grn-invoices');
const safeSegment = (val) => String(val || '').replace(/[^a-zA-Z0-9_-]/g, '_');

export const MAX_INVOICE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const GRIDFS_BUCKET_NAME = 'supplier_invoices';

export const ALLOWED_INVOICE_TYPES = {
  pdf: { mime: 'application/pdf', exts: ['pdf'] },
  jpg: { mime: 'image/jpeg', exts: ['jpg', 'jpeg'] },
  jpeg: { mime: 'image/jpeg', exts: ['jpg', 'jpeg'] },
  png: { mime: 'image/png', exts: ['png'] },
  webp: { mime: 'image/webp', exts: ['webp'] },
};

const getBucket = () => {
  const db = mongoose.connection?.db;
  if (!db) {
    throw new ApiError(503, 'Database connection is not ready for GridFS file storage.');
  }
  return new mongoose.mongo.GridFSBucket(db, { bucketName: GRIDFS_BUCKET_NAME });
};

/** Verifies actual file content via magic bytes so renamed executables are always rejected. */
export const detectSignatureMime = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // PDF: %PDF-
  if (buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46) {
    return 'application/pdf';
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
};

/** Validates extension, MIME type, size limit, and magic bytes; saves binary directly into MongoDB GridFS. */
export const saveSupplierInvoiceFile = async ({ tenantId, originalName, mimeType, base64Data }) => {
  const cleanOriginal = path.basename(String(originalName || '').trim()).slice(0, 180);
  if (!cleanOriginal) throw new ApiError(400, 'Attachment file name is required.');

  const ext = path.extname(cleanOriginal).replace('.', '').toLowerCase();
  const extSpec = ALLOWED_INVOICE_TYPES[ext];
  if (!extSpec) {
    throw new ApiError(
      400,
      `Unsupported file extension '.${ext || 'unknown'}'. Allowed formats: PDF, JPG, JPEG, PNG, WEBP.`
    );
  }

  const normalizedMime = String(mimeType || '').trim().toLowerCase();
  if (normalizedMime && normalizedMime !== extSpec.mime) {
    throw new ApiError(
      400,
      `File MIME type '${normalizedMime}' does not match extension '.${ext}'.`
    );
  }

  const rawBase64 = String(base64Data || '').replace(/^data:[^;]+;base64,/, '');
  if (!rawBase64) throw new ApiError(400, 'Attachment file content is empty.');

  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0) throw new ApiError(400, 'Attachment file content could not be decoded.');
  if (buffer.length > MAX_INVOICE_FILE_BYTES) {
    throw new ApiError(
      413,
      `File size (${(buffer.length / (1024 * 1024)).toFixed(2)} MB) exceeds the 10 MB maximum limit.`
    );
  }

  const detectedMime = detectSignatureMime(buffer);
  if (!detectedMime || detectedMime !== extSpec.mime) {
    throw new ApiError(
      400,
      `Invalid or corrupted file content. Expected a valid ${ext.toUpperCase()} file.`
    );
  }

  const storedFilename = `${crypto.randomUUID()}.${ext}`;
  const bucket = getBucket();

  const fileId = await new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(storedFilename, {
      contentType: detectedMime,
      metadata: {
        tenant_id: String(tenantId),
        original_name: cleanOriginal,
        extension: ext,
        mime_type: detectedMime,
      },
    });
    uploadStream.on('error', reject);
    uploadStream.on('finish', () => resolve(uploadStream.id));
    Readable.from(buffer).pipe(uploadStream);
  });

  return {
    original_name: cleanOriginal,
    stored_filename: storedFilename,
    storage_key: `gridfs:${String(fileId)}`,
    mime_type: detectedMime,
    extension: ext,
    file_size: buffer.length,
  };
};

/** Opens a readable MongoDB GridFS download stream (with read-only fallback for legacy pre-GridFS uploads). */
export const openTenantAttachmentStream = async (tenantId, storageKey) => {
  const rawKey = String(storageKey || '').trim();
  if (!rawKey.startsWith('gridfs:')) {
    const tenantDir = path.resolve(LEGACY_UPLOAD_ROOT, safeSegment(tenantId));
    const filename = path.basename(rawKey);
    const fullPath = path.resolve(tenantDir, filename);
    if (filename && fullPath.startsWith(tenantDir) && fs.existsSync(fullPath)) {
      return fs.createReadStream(fullPath);
    }
    throw new ApiError(404, 'Attachment file not found.');
  }
  const idStr = rawKey.slice('gridfs:'.length).trim();
  if (!mongoose.Types.ObjectId.isValid(idStr)) {
    throw new ApiError(404, 'Invalid GridFS attachment reference.');
  }

  const objectId = new mongoose.Types.ObjectId(idStr);
  const bucket = getBucket();
  const files = await bucket.find({ _id: objectId, 'metadata.tenant_id': String(tenantId) }).limit(1).toArray();
  if (!files || files.length === 0) {
    throw new ApiError(404, 'Attachment file not found in database.');
  }

  return bucket.openDownloadStream(objectId);
};
