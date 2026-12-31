/**
 * @file Optional Supplier Invoice Attachment drag-and-drop uploader & authorized viewer helper.
 * Supports PDF, JPG, JPEG, PNG, WEBP (max 10 MB) with progress bar, thumbnail, replace & remove.
 */
import React, { useEffect, useRef, useState } from 'react';
import { FileText, Image as ImageIcon, Paperclip, Replace, Trash2, UploadCloud } from 'lucide-react';
import { getStoredToken } from '../../api/client.js';

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTS = ['pdf', 'jpg', 'jpeg', 'png', 'webp'];
const ALLOWED_MIMES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

const DEFAULT_API_URL = import.meta.env.PROD
  ? 'https://paperplatepro.onrender.com/api/v1'
  : 'http://localhost:5000/api/v1';
const API_BASE_URL = (import.meta.env.VITE_API_URL || DEFAULT_API_URL).replace(/\/+$/, '');

export const formatFileSize = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export const validateInvoiceFile = (file) => {
  if (!file) return 'No file selected.';
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!ALLOWED_EXTS.includes(ext)) {
    return `Unsupported file type (.${ext || 'unknown'}). Allowed: PDF, JPG, JPEG, PNG, WEBP.`;
  }
  if (file.type && !ALLOWED_MIMES.includes(file.type.toLowerCase())) {
    return `Unsupported MIME type (${file.type}). Allowed: PDF, JPG, JPEG, PNG, WEBP.`;
  }
  if (file.size > MAX_BYTES) {
    return `File size (${formatFileSize(file.size)}) exceeds the 10 MB limit.`;
  }
  return '';
};

const readAsBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });

/** Uploads or replaces a GRN supplier invoice attachment with real upload progress via XHR. */
export async function uploadGrnAttachmentFile(grnId, file, { branchId = '', onProgress = null } = {}) {
  const err = validateInvoiceFile(file);
  if (err) throw new Error(err);

  const dataUrl = await readAsBase64(file);
  const body = JSON.stringify({
    file_name: file.name,
    mime_type: file.type || '',
    content_base64: dataUrl,
  });

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}/grns/${grnId}/attachment`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', 'application/json');
    const token = getStoredToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    if (branchId) xhr.setRequestHeader('x-branch-id', branchId);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      try {
        const payload = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) resolve(payload?.data || payload);
        else reject(new Error(payload?.message || `Upload failed (${xhr.status})`));
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error while uploading attachment.'));
    xhr.send(body);
  });
}

/** Fetches an authenticated blob URL for previewing/downloading a GRN attachment safely. */
export async function fetchGrnAttachmentObjectUrl(grnId, { download = false } = {}) {
  const token = getStoredToken();
  const url = `${API_BASE_URL}/grns/${grnId}/attachment${download ? '?download=1' : ''}`;
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const errPayload = await res.json().catch(() => null);
    throw new Error(errPayload?.message || `Failed to load attachment (${res.status})`);
  }
  const blob = await res.blob();
  return { objectUrl: URL.createObjectURL(blob), mimeType: blob.type || '' };
}

export function SupplierInvoiceUploader({
  file = null,
  onChange,
  progress = null,
  disabled = false,
  label = 'Supplier Invoice Attachment (Optional)',
}) {
  const inputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState('');
  const [thumbUrl, setThumbUrl] = useState('');

  useEffect(() => {
    if (!file || !file.type?.startsWith('image/')) {
      setThumbUrl('');
      return;
    }
    const url = URL.createObjectURL(file);
    setThumbUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleFile = (selected) => {
    if (!selected) return;
    const err = validateInvoiceFile(selected);
    if (err) {
      setError(err);
      return;
    }
    setError('');
    onChange(selected);
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (disabled) return;
    const dropped = e.dataTransfer?.files?.[0];
    if (dropped) handleFile(dropped);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="text-[12px] font-bold text-[#0F1E36] flex items-center gap-1.5">
          <Paperclip className="w-3.5 h-3.5 text-[#2F6F5E]" /> {label}
        </label>
        <span className="text-[11px] text-slate-400">PDF, JPG, JPEG, PNG, WEBP · Max 10 MB</span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
        className="hidden"
        disabled={disabled}
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {!file ? (
        <div
          onDragOver={(e) => { e.preventDefault(); if (!disabled) setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={`border-2 border-dashed rounded-xl px-4 py-4 text-center transition-colors ${
            dragOver
              ? 'border-[#174236] bg-[#EEF6F3]'
              : 'border-[#CBD8D2] bg-[#F8FBFA] hover:border-[#2F6F5E]'
          }`}
        >
          <UploadCloud className="w-6 h-6 mx-auto text-[#2F6F5E] mb-1" />
          <p className="text-[12.5px] font-semibold text-[#0F1E36]">
            Drag &amp; drop supplier invoice here, or{' '}
            <button
              type="button"
              disabled={disabled}
              onClick={() => inputRef.current?.click()}
              className="text-[#174236] underline font-bold hover:text-[#2F6F5E] cursor-pointer"
            >
              Browse Files
            </button>
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Optional — attach original PDF or photo received from supplier</p>
        </div>
      ) : (
        <div className="border border-[#DCE5E1] rounded-xl p-3 bg-[#F7FAF9] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {thumbUrl ? (
              <img src={thumbUrl} alt={file.name} className="w-11 h-11 rounded-lg object-cover border border-[#CBD5D1] shrink-0" />
            ) : (
              <div className="w-11 h-11 rounded-lg bg-[#E6F0EC] text-[#174236] flex items-center justify-center shrink-0">
                {file.type === 'application/pdf' ? <FileText className="w-5 h-5" /> : <ImageIcon className="w-5 h-5" />}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[12.5px] font-bold text-[#0F1E36] truncate">{file.name}</p>
              <p className="text-[11px] text-slate-500">{formatFileSize(file.size)}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={disabled}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1 h-[28px] px-2.5 text-[11.5px] font-semibold rounded-md bg-white text-[#0F1E36] hover:bg-[#F4F8F6] border border-[#D4DFDA] cursor-pointer"
            >
              <Replace className="w-3 h-3 text-[#2F6F5E]" /> Replace
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => { setError(''); onChange(null); }}
              className="inline-flex items-center gap-1 h-[28px] px-2.5 text-[11.5px] font-semibold rounded-md bg-white text-red-600 hover:bg-red-50 border border-red-200 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" /> Remove
            </button>
          </div>
        </div>
      )}

      {typeof progress === 'number' && progress > 0 && progress < 100 && (
        <div className="w-full h-1.5 bg-[#E6ECE9] rounded-full overflow-hidden">
          <div className="h-full bg-[#174236] transition-all duration-150" style={{ width: `${progress}%` }} />
        </div>
      )}

      {error && <p className="text-[11.5px] font-semibold text-red-600">{error}</p>}
    </div>
  );
}
