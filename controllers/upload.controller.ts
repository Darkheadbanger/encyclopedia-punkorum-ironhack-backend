// No try/catch: Express 5 sends async errors to the central error handler.

import type { Request, Response } from "express";
import { httpError } from "../types/httpError.ts";
import { httpSuccess } from "../types/httpSuccess.ts";
import type { UploadImageType } from "../types/index.ts";

// The uploader is handed over instead of being imported, so the tests run the real
// route, the real token check and the real multer against a fake Cloudinary.
export const createUploadImage = (uploadImage: UploadImageType) =>
  async (req: Request, res: Response) => {
    // multer puts the file here. Nothing there means the field was named something
    // else, or the form was empty.
    if (!req.file) {
      res.status(httpError.BadRequest).json({ error: 'No image was sent in the "image" field.' });
      return;
    }

    // The band keeps a URL, exactly like the covers from the Cover Art Archive.
    res.status(httpSuccess.Created).json({ imageUrl: await uploadImage(req.file) });
  };
