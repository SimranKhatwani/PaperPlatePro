/**
 * @file Purchase controllers
 * Handles purchase orders and goods receipt notes (GRN).
 */
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as purchase from '../services/purchase.service.js';

export const createPurchaseOrder = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'Purchase order created.', await purchase.createPurchaseOrderService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listPurchaseOrders = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Purchase orders fetched.', await purchase.listPurchaseOrdersService(req.tenantId, req.query, req.auth))
);
export const getPurchaseOrderById = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Purchase order fetched.', await purchase.getPurchaseOrderByIdService(req.tenantId, req.params.id, req.auth))
);
export const updatePurchaseOrder = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Purchase order updated.', await purchase.updatePurchaseOrderService(req.tenantId, req.params.id, req.body, req.auth.user_id, req.auth))
);
export const approvePurchaseOrder = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Purchase order approved.', await purchase.approvePurchaseOrderService(req.tenantId, req.params.id, req.auth.user_id, req.auth))
);
export const cancelPurchaseOrder = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'Purchase order cancelled.', await purchase.cancelPurchaseOrderService(req.tenantId, req.params.id, req.auth.user_id, req.auth))
);

export const createGrn = asyncHandler(async (req, res) =>
  ApiResponse.created(res, 'GRN created (pending inbound QC).', await purchase.createGrnService(req.tenantId, req.branchId, req.body, req.auth.user_id))
);
export const listGrns = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'GRNs fetched.', await purchase.listGrnsService(req.tenantId, req.query, req.auth))
);
export const getGrnById = asyncHandler(async (req, res) =>
  ApiResponse.ok(res, 'GRN fetched.', await purchase.getGrnByIdService(req.tenantId, req.params.id, req.auth))
);

export const uploadGrnAttachment = asyncHandler(async (req, res) =>
  ApiResponse.ok(
    res,
    'Supplier invoice attachment saved.',
    await purchase.uploadGrnAttachmentService(req.tenantId, req.params.id, req.body, req.auth.user_id, req.auth)
  )
);

export const downloadGrnAttachment = asyncHandler(async (req, res) => {
  const { stream, attachment } = await purchase.getGrnAttachmentFileService(
    req.tenantId,
    req.params.id,
    req.auth.user_id,
    req.auth
  );
  const isDownload = req.query.download === '1' || req.query.download === 'true';
  res.setHeader('Content-Type', attachment.mime_type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Disposition',
    `${isDownload ? 'attachment' : 'inline'}; filename="${encodeURIComponent(attachment.original_name)}"`
  );
  stream.on('error', () => {
    if (!res.headersSent) res.status(404).json({ success: false, message: 'Attachment stream failed.' });
    else res.end();
  });
  return stream.pipe(res);
});

export const removeGrnAttachment = asyncHandler(async (req, res) =>
  ApiResponse.ok(
    res,
    'Supplier invoice attachment removed.',
    await purchase.removeGrnAttachmentService(req.tenantId, req.params.id, req.auth.user_id, req.auth)
  )
);
