// Where a band's picture is, reading only the string stored in its `image` field.
//
// Kept out of migrateImagesToCloudinary.ts on purpose: that file runs as soon as it
// is imported, and importing it from a test would open the real database. These two
// functions touch nothing, so they can be tested on their own.

// The frontend lives in a sibling repository, as in download-art.ts.
const PUBLIC_IMAGES = process.env.FRONTEND_IMAGES_DIR
  || "../encylopedia-punkorum-ironhack/public/images";

/** Already moved: Cloudinary serves it. A second run must leave it alone. */
export const isOnCloudinary = (image: string) => image.includes("res.cloudinary.com");

/** A path starting with "/" is a file of the frontend repo ("/images/speed.jpg");
 *  anything else is an address to download (a Cover Art Archive URL). */
export const sourceOf = (image: string) =>
  image.startsWith("/")
    ? { kind: "file" as const, at: `${PUBLIC_IMAGES}${image.replace(/^\/images/, "")}` }
    : { kind: "url" as const, at: image };
