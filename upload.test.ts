// POST /upload, the only route that receives a file.
//
// Everything here is the real thing except Cloudinary: the token check, multer, its
// size limit, its format filter and the central error handler all run. The uploader
// is handed to createApp the way fetchImpl is handed to the MusicBrainz client, so
// no test ever sends bytes over the internet — and no spy is needed to prove it.

import { describe, it, expect } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { createApp } from "./app.ts";
import { MAX_IMAGE_BYTES } from "./routes/upload.routes.ts";
import type { UploadedFileInterface } from "./types/index.ts";

const MEMBER_ID = "507f1f77bcf86cd799439099";
const CLOUDINARY_URL =
  "https://res.cloudinary.com/demo/image/upload/v1/encyclopedia-punkorum/crass.jpg";

const token = () =>
  jwt.sign(
    { id: MEMBER_ID, email: "editor@punkorum.com", username: "editor" },
    process.env.TOKEN_SECRET!,
    { algorithm: "HS256", expiresIn: "1h" },
  );

// A stand-in written by hand, not a spy: it keeps what it was given, so a test can
// also show that it was never called at all.
const fakeCloudinary = () => {
  const received: UploadedFileInterface[] = [];
  return {
    received,
    uploadImage: async (file: UploadedFileInterface) => {
      received.push(file);
      return CLOUDINARY_URL;
    },
  };
};

// multer reads the content type the client announces, never the bytes, so a short
// buffer is enough everywhere except in the size test.
const sleeve = Buffer.from("these bytes stand in for a sleeve");

describe("POST /upload", () => {
  it("answers 201 with the URL Cloudinary serves the picture from", async () => {
    const cloudinary = fakeCloudinary();

    const response = await request(createApp({ uploadImage: cloudinary.uploadImage }))
      .post("/upload")
      .set("Authorization", `Bearer ${token()}`)
      .attach("image", sleeve, { filename: "crass.jpg", contentType: "image/jpeg" });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ imageUrl: CLOUDINARY_URL });

    // The bytes really went through multer and arrived whole.
    expect(cloudinary.received).toHaveLength(1);
    expect(cloudinary.received[0].originalname).toBe("crass.jpg");
    expect(cloudinary.received[0].mimetype).toBe("image/jpeg");
    expect(cloudinary.received[0].buffer.equals(sleeve)).toBe(true);
  });

  it("accepts a PNG and a WEBP too", async () => {
    for (const [filename, contentType] of [
      ["crass.png", "image/png"],
      ["crass.webp", "image/webp"],
    ]) {
      const cloudinary = fakeCloudinary();
      const response = await request(createApp({ uploadImage: cloudinary.uploadImage }))
        .post("/upload")
        .set("Authorization", `Bearer ${token()}`)
        .attach("image", sleeve, { filename, contentType });

      expect(response.status).toBe(201);
    }
  });

  it("refuses a visitor without a token, and never reads the file", async () => {
    const cloudinary = fakeCloudinary();

    const response = await request(createApp({ uploadImage: cloudinary.uploadImage }))
      .post("/upload")
      .attach("image", sleeve, { filename: "crass.jpg", contentType: "image/jpeg" });

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("Token missing or invalid.");
    // isAuthenticated runs before multer: nothing was uploaded.
    expect(cloudinary.received).toHaveLength(0);
  });

  it("refuses a file that is not an image", async () => {
    const cloudinary = fakeCloudinary();

    const response = await request(createApp({ uploadImage: cloudinary.uploadImage }))
      .post("/upload")
      .set("Authorization", `Bearer ${token()}`)
      .attach("image", Buffer.from("Gang Called Speed"), {
        filename: "lyrics.txt",
        contentType: "text/plain",
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Only a JPG, a PNG or a WEBP image is accepted.");
    expect(cloudinary.received).toHaveLength(0);
  });

  it("refuses a file over the size limit", async () => {
    const cloudinary = fakeCloudinary();
    const tooBig = Buffer.alloc(MAX_IMAGE_BYTES + 1, 0);

    const response = await request(createApp({ uploadImage: cloudinary.uploadImage }))
      .post("/upload")
      .set("Authorization", `Bearer ${token()}`)
      .attach("image", tooBig, { filename: "huge.jpg", contentType: "image/jpeg" });

    expect(response.status).toBe(413);
    expect(response.body.error).toBe("The image is larger than 2 MB.");
    expect(cloudinary.received).toHaveLength(0);
  });

  it("accepts a file right under the size limit", async () => {
    const cloudinary = fakeCloudinary();
    const justRight = Buffer.alloc(MAX_IMAGE_BYTES - 1024, 0);

    const response = await request(createApp({ uploadImage: cloudinary.uploadImage }))
      .post("/upload")
      .set("Authorization", `Bearer ${token()}`)
      .attach("image", justRight, { filename: "big.jpg", contentType: "image/jpeg" });

    expect(response.status).toBe(201);
  });

  it("says so when no file was sent", async () => {
    const cloudinary = fakeCloudinary();

    const response = await request(createApp({ uploadImage: cloudinary.uploadImage }))
      .post("/upload")
      .set("Authorization", `Bearer ${token()}`)
      .field("name", "Crass");

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('No image was sent in the "image" field.');
    expect(cloudinary.received).toHaveLength(0);
  });

  it("refuses a second file in the same request", async () => {
    const cloudinary = fakeCloudinary();

    const response = await request(createApp({ uploadImage: cloudinary.uploadImage }))
      .post("/upload")
      .set("Authorization", `Bearer ${token()}`)
      .attach("image", sleeve, { filename: "one.jpg", contentType: "image/jpeg" })
      .attach("image", sleeve, { filename: "two.jpg", contentType: "image/jpeg" });

    expect(response.status).toBe(400);
    expect(cloudinary.received).toHaveLength(0);
  });

  it("turns a Cloudinary failure into a 500, without leaking the details", async () => {
    const broken = async () => {
      throw new Error("Cloudinary is not configured on this server.");
    };

    const response = await request(createApp({ uploadImage: broken }))
      .post("/upload")
      .set("Authorization", `Bearer ${token()}`)
      .attach("image", sleeve, { filename: "crass.jpg", contentType: "image/jpeg" });

    expect(response.status).toBe(500);
    expect(response.body.error).toBe("Something went wrong on the server.");
  });
});
