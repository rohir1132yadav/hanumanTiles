import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import crypto from "crypto";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const createUpload = (folder, prefix) => {
  const uploadsDir = path.join(__dirname, "..", "uploads", folder);
  fs.mkdirSync(uploadsDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: function (req, file, cb) {
      cb(null, uploadsDir);
    },
    filename: function (req, file, cb) {
      const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
      const ext = path.extname(file.originalname);
      cb(null, `${prefix}-${uniqueSuffix}${ext}`);
    },
  });

  return multer({
    storage,
    fileFilter,
    limits: { fileSize: 2 * 1024 * 1024 },
  });
};

const fileFilter = (req, file, cb) => {
  const allowed = [".jpg", ".jpeg", ".png", ".gif", ".webp"];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error("Only image files (jpg, jpeg, png, gif, webp) are allowed."), false);
  }
};

const upload = createUpload("avatars", "avatar");

export const tileUpload = createUpload("tiles", "tile");

// ERP product photos (backend/uploads/products)
export const productImageUpload = createUpload("products", "product");

// Company logo shown on invoices (backend/uploads/branding)
export const brandingUpload = createUpload("branding", "logo");

// ERP proof-of-delivery photos (backend/uploads/deliveries)
export const deliveryPhotoUpload = createUpload("deliveries", "delivery");

// ERP expense bill photos (backend/uploads/expenses)
export const expenseBillUpload = createUpload("expenses", "bill");

export default upload;

// ERP documents (Phase 10): PDFs, images and office files, kept PRIVATE in backend/private/documents
// (never served by /uploads). The API streams them only after a permission check.
export const PRIVATE_DIR = process.env.PRIVATE_DIR || path.join(__dirname, "..", "private");
const DOC_EXT = [".pdf", ".jpg", ".jpeg", ".png", ".webp", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".txt"];
const privateUpload = (folder, allowed, maxMb) => {
  const dir = path.join(PRIVATE_DIR, folder);
  fs.mkdirSync(dir, { recursive: true });
  return multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => cb(null, dir),
      filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(12).toString("hex")}${path.extname(file.originalname).toLowerCase()}`),
    }),
    fileFilter: (req, file, cb) => (allowed.includes(path.extname(file.originalname).toLowerCase())
      ? cb(null, true)
      : cb(new Error(`This file type is not allowed (use ${allowed.join(", ")})`), false)),
    limits: { fileSize: maxMb * 1024 * 1024 },
  });
};
export const documentUpload = privateUpload("documents", DOC_EXT, 10);
// Backups uploaded for a restore (Super Admin only)
export const backupUpload = privateUpload("incoming", [".gz"], 500);
