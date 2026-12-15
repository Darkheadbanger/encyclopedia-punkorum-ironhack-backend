// Builds the Express application. server.ts starts it; the tests import it directly.

import express from "express";
import type { Request, Response, NextFunction } from "express";
import cors from "cors";
import morgan from "morgan";
import mongoose from "mongoose";
import rateLimit from "express-rate-limit";
import multer from "multer";
import bandRoutes from "./routes/band.routes.ts";
import reviewRoutes from "./routes/review.routes.ts";
import authRoutes from "./routes/auth.routes.ts";
import { createUploadRoutes, ImageFormatError, MAX_IMAGE_LABEL } from "./routes/upload.routes.ts";
import { uploadToCloudinary } from "./services/cloudinary.ts";
import type { BodyParserErrorType, CreateAppOptionsInterface } from "./types/index.ts";
import { httpError } from "./types/httpError.ts";

const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";
const MONGO_DUPLICATE_KEY = 11000;

// The uploader is an option with a real default: the tests pass their own and
// never reach Cloudinary, while server.ts goes on calling createApp().
export function createApp({ uploadImage = uploadToCloudinary }: CreateAppOptionsInterface = {}) {
  const app = express();

  // Render puts one proxy in front of us: without this, every visitor has the
  // proxy's IP and the rate limit treats them all as one person.
  app.set("trust proxy", 1);

  // Morgan logs one line per request (method, URL, status, time).
  // Silent during the tests, so their output stays readable.
  if (process.env.NODE_ENV !== "test") {
    app.use(morgan("dev"));
  }

  app.use(cors({ origin: FRONTEND_URL })); // only our frontend may call the API
  app.use(express.json({ limit: "100kb" })); // Security, avoid someone send too much data

  app.use(rateLimit({
    windowMs: 60 * 1000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests, please slow down." },
  }));

  app.use("/bands", bandRoutes);
  app.use("/reviews", reviewRoutes);
  app.use("/auth", authRoutes);
  // express.json() above ignores this one: a file travels as multipart/form-data,
  // so the 100 kb JSON limit does not apply and multer sets its own.
  app.use("/upload", createUploadRoutes(uploadImage));

  app.use((req, res) => {
    res.status(httpError.NotFound).json({ error: "Unknown endpoint." });
  });

  // Central error handler: every controller error ends up here (Express 5).
  // Express recognises an error handler by its 4 parameters, so `next` must stay.
  app.use((error: unknown, req: Request, res: Response, next: NextFunction) => {
    // Mongo refused a duplicate on a unique index. Which index it was decides the
    // answer: a second account on one email, or a second review of the same band.
    if ((error as { code?: number }).code === MONGO_DUPLICATE_KEY) {
      const conflictingFields = (error as { keyPattern?: Record<string, unknown> }).keyPattern ?? {};

      if ("author" in conflictingFields) {
        // 409, not 400: the request is well formed, it simply says something twice.
        return res.status(httpError.Conflict).json({
          error: "You have already reviewed this band. Edit your review instead.",
        });
      }

      return res.status(httpError.BadRequest).json({ error: "This email is already in use." });
    }

    if (error instanceof mongoose.Error.ValidationError) {
      const first = Object.values(error.errors)[0];
      return res.status(httpError.BadRequest).json({ error: first.message });
    }

    // An id that is not an ObjectId (/bands/hello) is a band that does not exist;
    // a wrong type on another field ({ name: 42 }) is a client error.
    if (error instanceof mongoose.Error.CastError) {
      if (error.path === "_id") {
        return res.status(httpError.NotFound).json({ error: "Band not found." });
      }
      return res.status(httpError.BadRequest).json({ error: `"${error.path}" has the wrong type.` });
    }

    // multer refused the file before it ever reached Cloudinary.
    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(httpError.PayloadTooLarge).json({
          error: `The image is larger than ${MAX_IMAGE_LABEL}.`,
        });
      }
      return res.status(httpError.BadRequest).json({
        error: 'Send one single file, in a field named "image".',
      });
    }

    if (error instanceof ImageFormatError) {
      return res.status(httpError.BadRequest).json({ error: error.message });
    }

    const { type } = error as { type?: BodyParserErrorType };
    if (type === "entity.parse.failed") {
      return res.status(httpError.BadRequest).json({ error: "The request body is not valid JSON." });
    }
    if (type === "entity.too.large") {
      return res.status(httpError.PayloadTooLarge).json({ error: "The request body is too large." });
    }

    console.error(error); // details stay on the server, the client gets a generic message
    res.status(httpError.InternalServerError).json({ error: "Something went wrong on the server." });
  });

  return app;
}
