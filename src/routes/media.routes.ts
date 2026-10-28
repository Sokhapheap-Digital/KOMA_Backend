import { Router, Request, Response } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.js';
import { authenticate } from '../middlewares/auth.js';

const router = Router();

// Ensure upload directory exists
if (!fs.existsSync(env.UPLOAD_DIR)) {
  fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });
}

// The extension comes from the validated MIME type, never from the client's filename, so an
// upload can't be served back from /uploads as HTML or script.
const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, env.UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    cb(null, `${uuidv4()}${EXTENSION_BY_MIME[file.mimetype] || ''}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: (_req, file, cb) => {
    if (EXTENSION_BY_MIME[file.mimetype]) {
      cb(null, true);
    } else {
      cb(Object.assign(new Error('Invalid file type. Only JPEG, PNG, and WebP images are allowed.'), { statusCode: 400 }));
    }
  },
});

router.post(
  '/upload',
  authenticate,
  upload.single('file'),
  (req: Request, res: Response): void => {
    if (!req.file) {
      res.status(400).json({ error: 'No image file uploaded.' });
      return;
    }

    const host = req.get('host') || `localhost:${env.PORT}`;
    const protocol = req.protocol;
    const fileUrl = `${protocol}://${host}/uploads/${req.file.filename}`;

    res.status(201).json({
      url: fileUrl,
      thumbnailUrl: fileUrl,
    });
  }
);

export default router;
