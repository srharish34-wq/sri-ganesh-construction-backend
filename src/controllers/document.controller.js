import ProjectDocument from '../models/ProjectDocument.js';
import Project from '../models/Project.js';
import * as mediaService from '../services/media.service.js';
import * as docService from '../services/document.service.js';
import { logAudit } from '../services/audit.service.js';
import { resolveProjectAccess } from '../middleware/projectAccess.js';
import { MAX_DOCUMENT_BYTES } from '../validators/document.validator.js';
import { ROLES } from '../config/constants.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const isAdmin = (u) => u.role === ROLES.SUPER_ADMIN;
const notFound = () => new ApiError(404, 'Document not found');

// A failed audit entry must never break an upload
async function audit(req, data) {
  try { await logAudit(req, data); } catch (e) { console.error('⚠️ Audit failed:', e?.message || e); }
}

function shape(doc, role) {
  const obj = doc.toJSON();
  const urls = docService.documentUrls(doc);
  obj.url = urls.url;
  obj.thumbUrl = urls.thumbUrl;
  obj.sizeBytes = doc.cloudinary?.bytes;
  if (role === ROLES.CUSTOMER) {
    for (const k of ['cloudinary', 'uploadedBy', 'isCustomerVisible', 'isDeleted', 'deletedAt', 'deletedBy']) delete obj[k];
  } else {
    delete obj.cloudinary;
  }
  return obj;
}

async function loadDoc(req) {
  const doc = await ProjectDocument.findOne({ _id: req.params.documentId, isDeleted: false });
  if (!doc) throw notFound();
  const project = await Project.findById(doc.project);
  const role = project && (await resolveProjectAccess(req.user, project));
  if (!role || (project.isArchived && !isAdmin(req.user))) throw notFound();
  if (req.user.role === ROLES.WORKER) throw new ApiError(403, 'You do not have permission to do this');
  if (req.user.role === ROLES.CUSTOMER && !doc.isCustomerVisible) throw notFound();
  return { doc, project };
}

// POST /documents/upload-signature   (admin only)
export const getUploadSignature = asyncHandler(async (req, res) => {
  res.json({ success: true, data: docService.createDocumentSignature(req.project._id, req.body.kind) });
});

// POST /documents   (admin only). The server checks the file with Cloudinary first.
export const registerDocument = asyncHandler(async (req, res) => {
  const b = req.body;
  const resourceType = docService.KIND_RESOURCE[b.kind];
  const asset = await mediaService.verifyUpload(b.cloudinary.publicId, resourceType);
  if (asset.bytes > MAX_DOCUMENT_BYTES) {
    await mediaService.destroyAsset(b.cloudinary.publicId, resourceType);
    throw new ApiError(400, 'The file is too large (maximum 10 MB)');
  }

  let doc;
  try {
    doc = await ProjectDocument.create({
      project: req.project._id,
      uploadedBy: req.user._id,
      name: b.name,
      category: b.category,
      kind: b.kind,
      isCustomerVisible: b.isCustomerVisible,
      cloudinary: { publicId: asset.public_id, resourceType, format: asset.format, bytes: asset.bytes },
    });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'This file was already registered');
    throw err;
  }
  await audit(req, { action: 'document.upload', entityType: 'ProjectDocument', entityId: doc._id, project: req.project._id, note: b.name });
  res.status(201).json({ success: true, data: shape(doc, req.user.role) });
});

// GET /documents?projectId=...   customers get only shared documents of their own project
export const listDocuments = asyncHandler(async (req, res) => {
  const q = req.validated.query;
  const filter = { project: req.project._id, isDeleted: false };
  if (q.category) filter.category = q.category;
  if (req.user.role === ROLES.CUSTOMER) filter.isCustomerVisible = true;

  let query = ProjectDocument.find(filter).sort({ createdAt: -1 }).limit(200);
  if (req.user.role !== ROLES.CUSTOMER) query = query.populate('uploadedBy', 'name');
  const rows = await query;
  res.json({ success: true, data: { items: rows.map((d) => shape(d, req.user.role)) } });
});

export const getDocument = asyncHandler(async (req, res) => {
  const { doc } = await loadDoc(req);
  res.json({ success: true, data: shape(doc, req.user.role) });
});

// PATCH /documents/:documentId   (admin only)
export const updateDocument = asyncHandler(async (req, res) => {
  if (!isAdmin(req.user)) throw new ApiError(403, 'Only the admin can change documents');
  const { doc, project } = await loadDoc(req);
  const before = { name: doc.name, category: doc.category, isCustomerVisible: doc.isCustomerVisible };
  for (const k of ['name', 'category', 'isCustomerVisible']) if (req.body[k] !== undefined) doc.set(k, req.body[k]);
  if (doc.isModified()) {
    await doc.save();
    await audit(req, {
      action: before.isCustomerVisible !== doc.isCustomerVisible ? 'document.visibility_change' : 'document.update',
      entityType: 'ProjectDocument', entityId: doc._id, project: project._id, before,
      after: { name: doc.name, category: doc.category, isCustomerVisible: doc.isCustomerVisible },
    });
  }
  res.json({ success: true, data: shape(doc, req.user.role) });
});

// DELETE /documents/:documentId   (admin only, soft delete)
export const deleteDocument = asyncHandler(async (req, res) => {
  if (!isAdmin(req.user)) throw new ApiError(403, 'Only the admin can delete documents');
  const { doc, project } = await loadDoc(req);
  doc.isDeleted = true;
  doc.deletedAt = new Date();
  doc.deletedBy = req.user._id;
  await doc.save();
  await audit(req, { action: 'document.delete', entityType: 'ProjectDocument', entityId: doc._id, project: project._id, note: req.body.reason });
  res.json({ success: true, message: 'Document removed' });
});