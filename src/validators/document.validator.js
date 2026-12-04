import { z } from 'zod';
import { objectId, idParam, optional, reason } from './common.validator.js';
import { DOCUMENT_CATEGORIES } from '../models/ProjectDocument.js';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB
export const documentFolder = (projectId) => `sgc/projects/${projectId}/documents/`;

const PDF_MIME = ['application/pdf'];
const IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'];

export const uploadSignatureSchema = z.object({
  body: z
    .object({
      projectId: objectId,
      kind: z.enum(['pdf', 'image']),
      mimeType: z.enum([...PDF_MIME, ...IMAGE_MIME]),
      fileSizeBytes: z.number().int().positive().max(MAX_DOCUMENT_BYTES, 'The file is too large (maximum 10 MB)'),
    })
    .refine((d) => (d.kind === 'pdf' ? PDF_MIME : IMAGE_MIME).includes(d.mimeType), {
      path: ['mimeType'],
      message: 'File type does not match',
    }),
});

export const registerDocumentSchema = z.object({
  body: z
    .object({
      projectId: objectId,
      name: z.string().trim().min(2, 'Enter a name').max(120),
      category: z.enum(DOCUMENT_CATEGORIES).default('other'),
      kind: z.enum(['pdf', 'image']),
      isCustomerVisible: z.boolean().default(true),
      cloudinary: z.object({
        publicId: z.string().trim().min(5).max(250),
        resourceType: z.enum(['raw', 'image']),
        format: optional(z.string().trim().max(10)),
        bytes: z.number().int().min(1),
      }),
    })
    .refine((d) => d.cloudinary.publicId.startsWith(documentFolder(d.projectId)), {
      path: ['cloudinary', 'publicId'],
      message: 'File was not uploaded to this project folder',
    })
    .refine((d) => d.cloudinary.resourceType === (d.kind === 'pdf' ? 'raw' : 'image'), {
      path: ['kind'],
      message: 'File type does not match',
    }),
});

export const listDocumentSchema = z.object({
  query: z.object({
    projectId: objectId,
    category: z.enum(DOCUMENT_CATEGORIES).optional(),
  }),
});

export const documentIdSchema = z.object({ params: idParam('documentId') });

export const updateDocumentSchema = z.object({
  params: idParam('documentId'),
  body: z
    .object({
      name: z.string().trim().min(2).max(120),
      category: z.enum(DOCUMENT_CATEGORIES),
      isCustomerVisible: z.boolean(),
    })
    .partial()
    .refine((d) => Object.keys(d).length > 0, { message: 'Provide at least one field to update' }),
});

export const deleteDocumentSchema = z.object({
  params: idParam('documentId'),
  body: z.object({ reason: reason(5, 300) }),
});