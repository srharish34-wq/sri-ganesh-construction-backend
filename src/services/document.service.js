import crypto from 'crypto';
import cloudinary, { isCloudinaryConfigured } from '../config/cloudinary.js';
import { env } from '../config/env.js';
import { assertConfigured } from './media.service.js';

// PDFs are stored as Cloudinary "raw" files, images as normal images
export const KIND_RESOURCE = { pdf: 'raw', image: 'image' };

export function createDocumentSignature(projectId, kind) {
  assertConfigured();
  const resourceType = KIND_RESOURCE[kind];
  // For raw files the extension must be part of the public id
  const publicId = `sgc/projects/${projectId}/documents/${crypto.randomUUID()}${kind === 'pdf' ? '.pdf' : ''}`;
  const timestamp = Math.round(Date.now() / 1000);
  const signature = cloudinary.utils.api_sign_request(
    { public_id: publicId, timestamp, type: 'authenticated' },
    env.CLOUDINARY_API_SECRET
  );
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/${resourceType}/upload`,
    apiKey: env.CLOUDINARY_API_KEY,
    timestamp,
    signature,
    publicId,
    type: 'authenticated',
    resourceType,
  };
}

export function documentUrls(doc) {
  if (!isCloudinaryConfigured) return { url: null, thumbUrl: null };
  const { publicId, resourceType } = doc.cloudinary;
  const base = { resource_type: resourceType, type: 'authenticated', sign_url: true, secure: true };
  if (resourceType === 'raw') return { url: cloudinary.url(publicId, base), thumbUrl: null };
  return {
    url: cloudinary.url(publicId, { ...base, transformation: [{ width: 2000, crop: 'limit' }, { quality: 'auto', fetch_format: 'auto' }] }),
    thumbUrl: cloudinary.url(publicId, { ...base, transformation: [{ width: 400, height: 400, crop: 'limit' }, { quality: 'auto', fetch_format: 'auto' }] }),
  };
}