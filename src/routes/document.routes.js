import { Router } from 'express';
import * as ctrl from '../controllers/document.controller.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/authenticate.js';
import { projectAccess } from '../middleware/projectAccess.js';
import { uploadLimiter } from '../middleware/rateLimiter.js';
import { ROLES } from '../config/constants.js';
import {
  uploadSignatureSchema, registerDocumentSchema, listDocumentSchema,
  documentIdSchema, updateDocumentSchema, deleteDocumentSchema,
} from '../validators/document.validator.js';

const router = Router();
router.use(authenticate);
const { SUPER_ADMIN, ENGINEER, CUSTOMER } = ROLES;

const uploaders = projectAccess({ from: 'body', roles: [SUPER_ADMIN] });
const readers = projectAccess({ from: 'query', roles: [SUPER_ADMIN, ENGINEER, CUSTOMER] });

router.post('/upload-signature', uploadLimiter, validate(uploadSignatureSchema), uploaders, ctrl.getUploadSignature);
router.post('/', uploadLimiter, validate(registerDocumentSchema), uploaders, ctrl.registerDocument);
router.get('/', validate(listDocumentSchema), readers, ctrl.listDocuments);
router.get('/:documentId', validate(documentIdSchema), ctrl.getDocument);
router.patch('/:documentId', validate(updateDocumentSchema), ctrl.updateDocument);
router.delete('/:documentId', validate(deleteDocumentSchema), ctrl.deleteDocument);

export default router;