// Types of the API: createApp options, MusicBrainz client options and error responses.

import type { UploadImageType } from "./upload.ts";

export interface CreateAppOptionsInterface {
  // Replaced in the tests, so the real MusicBrainz is never called.
  fetchImpl?: typeof fetch;
  // Pause before retrying a rate-limited MusicBrainz call. The tests set it to 0.
  retryDelayMs?: number;
  // Replaced in the tests, so the real Cloudinary is never called.
  uploadImage?: UploadImageType;
}

// Every error response of this API has this shape.
export interface ApiErrorInterface {
  error: string;
}

// The errors thrown by express.json() that we turn into client errors.
export type BodyParserErrorType = "entity.parse.failed" | "entity.too.large";
