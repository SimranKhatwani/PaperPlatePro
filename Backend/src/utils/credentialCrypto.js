/**
 * @file AES-256-GCM authenticated encryption utility for recoverable credentials.
 * Uses a 256-bit key exclusively from Backend environment variables (CREDENTIAL_ENCRYPTION_KEY).
 * Never exposes keys, ciphertext, or plaintext in logs or error messages.
 */
import crypto from 'node:crypto';
import { env } from '../config/env.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // Recommended 96-bit IV for GCM
const VERSION = 'v1';

const getEncryptionKey = () => {
  const keyHex = env.CREDENTIAL_ENCRYPTION_KEY;
  if (!keyHex || !/^[0-9a-fA-F]{64}$/.test(keyHex)) {
    throw new Error('CREDENTIAL_ENCRYPTION_KEY is missing or invalid (must be 64 hex characters).');
  }
  return Buffer.from(keyHex, 'hex');
};

/**
 * Encrypts a plaintext credential using AES-256-GCM with a random IV.
 * Output format: v1:<ivHex>:<authTagHex>:<cipherHex>
 */
export const encryptCredential = (plainText) => {
  if (typeof plainText !== 'string' || plainText.length === 0) {
    throw new Error('Cannot encrypt an empty credential.');
  }
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${VERSION}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
};

/**
 * Decrypts a versioned AES-256-GCM envelope and verifies authentication tag integrity.
 */
export const decryptCredential = (envelope) => {
  if (!envelope || typeof envelope !== 'string') return null;
  const parts = envelope.split(':');
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Invalid encrypted credential format.');
  }
  const [, ivHex, authTagHex, cipherHex] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(cipherHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
};
