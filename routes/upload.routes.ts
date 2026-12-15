// The /upload endpoint. Members only, one picture at a time.

import { Router } from "express";
import multer from "multer";
import { isAuthenticated } from "../middleware/isAuthenticated.ts";
import { createUploadImage } from "../controllers/upload.controller.ts";
import type { UploadImageType } from "../types/index.ts";

// Big enough for a sleeve, small enough that nobody fills the account.
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGE_LABEL = "2 MB";

// What a browser sends for a .jpg, a .png and a .webp. The extension is not checked:
// anyone can rename a file, the content type is what the browser read.
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Raised by the filter below when the file is not one of the three formats. */
export class ImageFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageFormatError";
  }
}

// memoryStorage: the bytes stay in RAM and go straight to Cloudinary. Nothing is
// written to the server's disk, which Render wipes at every deploy anyway.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  fileFilter: (req, file, callback) => {
    if (!ALLOWED_IMAGE_TYPES.includes(file.mimetype)) {
      callback(new ImageFormatError("Only a JPG, a PNG or a WEBP image is accepted."));
      return;
    }
    callback(null, true);
  },
});

export const createUploadRoutes = (uploadImage: UploadImageType) => {
  const router = Router();

  // isAuthenticated comes first on purpose: a stranger's file is refused before
  // multer reads a single byte of it.
  router.post("/", isAuthenticated, upload.single("image"), createUploadImage(uploadImage));

  return router;
};
