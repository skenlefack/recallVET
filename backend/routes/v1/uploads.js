const express = require('express');
const router = express.Router();
const { body, param } = require('express-validator');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const validate = require('../../middleware/validate');
const asyncHandler = require('../../utils/asyncHandler');
const db = require('../../config/db');

const crypto = require('crypto');

const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');

const ALLOWED_ENTITY_TYPES = [
  'animal', 'party', 'appointment', 'encounter', 'hospitalization', 'surgery',
  'lab_request', 'invoice', 'prescription', 'vaccination',
  'farm', 'herd', 'visit', 'healthEvent',
  'dispense', 'product', 'general'
];

// Extension is derived from the validated MIME type, never from the client filename
const ALLOWED_MIME_TYPES = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'text/csv': '.csv',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx'
};

// Multer config for file attachments — files are NOT publicly served, only via GET /file/:id
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(UPLOADS_ROOT, 'attachments', String(req.tenant.id));
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    cb(null, `${crypto.randomUUID()}${ALLOWED_MIME_TYPES[file.mimetype]}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    if (ALLOWED_MIME_TYPES[file.mimetype]) {
      cb(null, true);
    } else {
      cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', 'file'));
    }
  }
});

// Resolve a stored path and make sure it stays inside the uploads directory
function resolveStoragePath(storagePath) {
  const filePath = path.resolve(__dirname, '../../', storagePath);
  if (!filePath.startsWith(UPLOADS_ROOT + path.sep)) return null;
  return filePath;
}

function removeUploadedFile(file) {
  if (file && fs.existsSync(file.path)) fs.unlinkSync(file.path);
}

// POST /api/v1/uploads — Upload a file attachment
router.post('/', upload.single('file'), [
  body('entity_type').trim().isIn(ALLOWED_ENTITY_TYPES).withMessage('Invalid entity_type'),
  body('entity_id').isInt({ min: 1 }).withMessage('entity_id must be a positive integer'),
  (req, res, next) => {
    // Drop the stored file if validation fails
    res.on('finish', () => { if (res.statusCode >= 400) removeUploadedFile(req.file); });
    next();
  },
  validate
], asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No file uploaded.' });
  }

  const { entity_type, entity_id } = req.body;
  const storagePath = `uploads/attachments/${req.tenant.id}/${req.file.filename}`;

  const [result] = await db.query(
    `INSERT INTO rv_attachment (tenant_id, entity_type, entity_id, original_name, filename, mime_type, size_bytes, storage_path, uploaded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      req.tenant.id,
      entity_type,
      entity_id,
      req.file.originalname,
      req.file.filename,
      req.file.mimetype,
      req.file.size,
      storagePath,
      req.user.id
    ]
  );

  res.status(201).json({
    success: true,
    message: 'File uploaded.',
    data: {
      id: result.insertId,
      original_name: req.file.originalname,
      filename: req.file.filename,
      mime_type: req.file.mimetype,
      size_bytes: req.file.size,
      storage_path: storagePath
    }
  });
}));

// GET /api/v1/uploads/:entityType/:entityId — List attachments for an entity
router.get('/:entityType/:entityId', [
  param('entityType').trim().notEmpty().withMessage('entityType is required'),
  param('entityId').isInt({ min: 1 }).withMessage('entityId must be a positive integer'),
  validate
], asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    `SELECT a.id, a.original_name, a.filename, a.mime_type, a.size_bytes, a.storage_path, a.created_at,
            u.first_name AS uploaded_by_first, u.last_name AS uploaded_by_last
     FROM rv_attachment a
     LEFT JOIN rv_users u ON u.id = a.uploaded_by
     WHERE a.tenant_id = ? AND a.entity_type = ? AND a.entity_id = ?
     ORDER BY a.created_at DESC`,
    [req.tenant.id, req.params.entityType, req.params.entityId]
  );

  res.json({ success: true, data: rows });
}));

// GET /api/v1/uploads/file/:id — Download/serve a specific attachment
router.get('/file/:id', [
  param('id').isInt({ min: 1 }).withMessage('id must be a positive integer'),
  validate
], asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    'SELECT * FROM rv_attachment WHERE id = ? AND tenant_id = ?',
    [req.params.id, req.tenant.id]
  );

  if (rows.length === 0) {
    return res.status(404).json({ success: false, message: 'Attachment not found.' });
  }

  const attachment = rows[0];
  const filePath = resolveStoragePath(attachment.storage_path);

  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ success: false, message: 'File not found on disk.' });
  }

  // Inline display only for safe types (PDF / images); everything else is forced to download
  const inlineTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
  const disposition = inlineTypes.includes(attachment.mime_type) ? 'inline' : 'attachment';
  res.setHeader('Content-Type', attachment.mime_type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  res.setHeader('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(attachment.original_name)}`);
  res.sendFile(filePath);
}));

// DELETE /api/v1/uploads/:id — Delete attachment (remove file + DB record)
router.delete('/:id', [
  param('id').isInt({ min: 1 }).withMessage('id must be a positive integer'),
  validate
], asyncHandler(async (req, res) => {
  const [rows] = await db.query(
    'SELECT * FROM rv_attachment WHERE id = ? AND tenant_id = ?',
    [req.params.id, req.tenant.id]
  );

  if (rows.length === 0) {
    return res.status(404).json({ success: false, message: 'Attachment not found.' });
  }

  const attachment = rows[0];
  const filePath = resolveStoragePath(attachment.storage_path);

  // Remove file from disk
  if (filePath && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  // Remove DB record
  await db.query('DELETE FROM rv_attachment WHERE id = ?', [req.params.id]);

  res.json({ success: true, message: 'Attachment deleted.' });
}));

// Multer error handler
router.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ success: false, message: 'File too large. Maximum size is 5MB.' });
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({ success: false, message: 'File type not allowed. Accepted: PDF, JPEG, PNG, WebP, CSV, Word, Excel.' });
    }
    return res.status(400).json({ success: false, message: err.message });
  }
  next(err);
});

module.exports = router;
