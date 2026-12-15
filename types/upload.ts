// Types of the picture upload: what the route hands over, and who does the sending.

// What multer keeps in memory for one file. Only the three fields the uploader
// needs are listed, so a test can build one by hand without importing multer.
export interface UploadedFileInterface {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}

// The upload itself. createApp() takes one, so the tests can hand the real route a
// fake that never leaves the machine — the same idea as fetchImpl for MusicBrainz.
export type UploadImageType = (file: UploadedFileInterface) => Promise<string>;
