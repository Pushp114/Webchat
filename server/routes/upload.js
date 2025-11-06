import express from 'express';
import multer from 'multer';
import { authenticate } from '../middleware/auth.js';
import path from 'path';
import fs from 'fs';
import { uploadToCloudinary, getCloudinaryThumbnail, isCloudinaryConfigured } from '../config/cloudinaryConfig.js';
import streamifier from 'streamifier';

const router = express.Router();

// Cloudinary configuration is now handled in cloudinaryConfig.js

// Configure multer for memory storage (for Cloudinary) or disk storage (fallback)
const memoryStorage = multer.memoryStorage();

const diskStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = 'uploads/';
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

// Use memory storage for Cloudinary, disk storage for local fallback
const upload = multer({
  storage: isCloudinaryConfigured ? memoryStorage : diskStorage,
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB max
  },
  fileFilter: (req, file, cb) => {
    // Accept all file types for maximum compatibility
    // Common types: images, videos, documents, audio, etc.
    const allowedMimeTypes = [
      /^image\//,           // All images (jpg, png, gif, webp, etc.)
      /^video\//,           // All videos (mp4, webm, mov, etc.)
      /^audio\//,           // All audio (mp3, wav, ogg, etc.)
      /^application\/pdf$/,  // PDF files
      /^application\/msword$/, // DOC files
      /^application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document$/, // DOCX
      /^application\/vnd\.ms-excel$/, // XLS
      /^application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet$/, // XLSX
      /^application\/zip$/,  // ZIP files
      /^application\/x-rar-compressed$/, // RAR files
      /^text\//,             // Text files
    ];

    // Check if mimetype matches any allowed pattern
    const isAllowed = allowedMimeTypes.some(pattern => pattern.test(file.mimetype));
    
    if (isAllowed || !file.mimetype) {
      // Allow if matches pattern or if mimetype is unknown (some browsers don't send mimetype)
      cb(null, true);
    } else {
      // Still allow but log warning
      console.warn(`Unknown file type: ${file.mimetype}, allowing anyway`);
      cb(null, true);
    }
  }
});

// uploadToCloudinary is now imported from cloudinaryConfig.js

// @route   POST /api/upload
// @desc    Upload file (Cloudinary or local storage)
// @access  Private/Guest
router.post('/', upload.single('file'), async (req, res) => {
  // Allow both authenticated and guest users
  const token = req.headers.authorization?.replace('Bearer ', '') || req.body.token;
  const guestUserId = req.headers['x-guest-user-id'] || req.body.guestUserId;
  
  // If no auth, allow guest uploads
  if (!token && !guestUserId) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    let fileUrl;
    let thumbnailUrl = null;

    // Try Cloudinary first if configured
    if (isCloudinaryConfigured && req.file.buffer) {
      try {
        const result = await uploadToCloudinary(req.file.buffer, {
          public_id: `chat_${Date.now()}_${Math.round(Math.random() * 1E9)}`
        });
        
        fileUrl = result.secure_url;
        
        // Generate thumbnail for images and videos
        if (result.resource_type === 'image' && result.secure_url) {
          thumbnailUrl = getCloudinaryThumbnail(result.public_id, 'image');
        } else if (result.resource_type === 'video' && result.secure_url) {
          thumbnailUrl = getCloudinaryThumbnail(result.public_id, 'video');
        }
        
        console.log('[Upload] Cloudinary upload successful:', {
          url: fileUrl,
          thumbnail: thumbnailUrl,
          public_id: result.public_id
        });
      } catch (cloudinaryError) {
        console.error('Cloudinary upload error:', cloudinaryError);
        // Fallback to local storage if Cloudinary fails
        console.log('Falling back to local storage...');
      }
    }

    // Fallback to local storage
    if (!fileUrl) {
      if (req.file.path) {
        // Disk storage was used
        fileUrl = `/uploads/${req.file.filename}`;
      } else if (req.file.buffer) {
        // Need to save buffer to disk (when Cloudinary not configured or failed)
        const uploadDir = 'uploads/';
        if (!fs.existsSync(uploadDir)) {
          fs.mkdirSync(uploadDir, { recursive: true });
        }
        
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const extension = path.extname(req.file.originalname) || '.bin';
        const filename = uniqueSuffix + extension;
        const filepath = path.join(uploadDir, filename);
        
        fs.writeFileSync(filepath, req.file.buffer);
        fileUrl = `/uploads/${filename}`;
      } else {
        return res.status(400).json({ error: 'File data not available' });
      }
    }

    const responseData = {
      url: fileUrl,
      thumbnail: thumbnailUrl,
      filename: req.file.originalname,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      size: req.file.size
    };
    
    console.log('[Upload] File uploaded successfully:', {
      url: fileUrl,
      originalName: req.file.originalname,
      size: req.file.size,
      mimeType: req.file.mimetype
    });
    
    res.json(responseData);
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: error.message || 'Upload failed' });
  }
});

export default router;
