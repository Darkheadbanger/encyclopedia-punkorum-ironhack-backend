// The only file that talks to Cloudinary.
//
// multer-storage-cloudinary is the usual glue, but its last release still asks for
// cloudinary 1.x while the current one is 2.x, so it is not used here. multer keeps
// the file in memory and this function sends the bytes itself: one dependency less,
// and the upload stays a plain function the tests can replace.

import { v2 as cloudinary } from "cloudinary";
import { CLOUDINARY_FOLDER, cloudinaryConfig } from "../config/cloudinary.ts";
import type { UploadedFileInterface } from "../types/index.ts";

/** Sends the bytes to Cloudinary and answers with the URL it serves them from. */
export const uploadToCloudinary = (file: UploadedFileInterface) =>
  new Promise<string>((resolve, reject) => {
    // Configured at call time, not at import: see config/cloudinary.ts.
    cloudinary.config(cloudinaryConfig());

    // upload_stream is a callback API, hence the Promise around it.
    const stream = cloudinary.uploader.upload_stream(
      { folder: CLOUDINARY_FOLDER, resource_type: "image" },
      (error, result) => {
        if (result) {
          // https, so the picture loads on a site served over https
          resolve(result.secure_url);
          return;
        }
        reject(error ?? new Error("Cloudinary answered without a URL."));
      },
    );

    stream.end(file.buffer);
  });
