// Moves the pictures of the bands already stored onto Cloudinary, one at a time.
//
// NOT needed for the upload to work: `image` is a string and stays one, so a band
// pointing at /images/wire.jpg and a band pointing at a Cloudinary URL display the
// same way. This script only exists to end up with every picture in one place.
//
// It writes NOTHING unless it is asked twice: a band by name, and --write. Without
// --write it says what it would do and stops. It is also idempotent (a band already
// on Cloudinary is skipped) and non-destructive (the file in public/images stays
// where it is, so putting the old value back is one line).
//
//   npm run migrate-images -- --band "Speed"             # dry run, says what it would do
//   npm run migrate-images -- --band "Speed" --write     # really writes, one band
//   npm run migrate-images -- --all                      # dry run, every band
//   npm run migrate-images -- --all --write              # really writes, every band
//
// The .env of this project points at the PRODUCTION database. --write means production.

import "dotenv/config";
import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import { connectToDatabase, disconnectFromDatabase } from "./db/index.ts";
import Band from "./models/Band.model.ts";
import { uploadToCloudinary } from "./services/cloudinary.ts";
import { isOnCloudinary, sourceOf } from "./services/imageSource.ts";

const bytesOf = async (image: string) => {
  const source = sourceOf(image);
  if (source.kind === "file") return readFile(source.at);

  const response = await fetch(source.at);
  if (!response.ok) throw new Error(`${source.at} answered ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
};

const args = process.argv.slice(2);
const wanted = args.includes("--band") ? args[args.indexOf("--band") + 1] : undefined;
const everyBand = args.includes("--all");
const write = args.includes("--write");

async function migrate() {
  if (!wanted && !everyBand) {
    console.error('Name a band with --band "Speed", or ask for --all. Nothing was read.');
    process.exit(1);
  }

  await connectToDatabase();
  // Said out loud before anything else: --write on this database is the real site.
  console.log(`Database: ${mongoose.connection.name}`);
  console.log(write ? "MODE: WRITING for real.\n" : "MODE: dry run, nothing will be written.\n");

  const query = wanted ? { name: wanted } : {};
  const bands = await Band.find(query).select("name image");

  if (bands.length === 0) {
    console.log(wanted ? `No band called "${wanted}".` : "No band at all.");
    await disconnectFromDatabase();
    return;
  }

  let moved = 0;
  let skipped = 0;
  let failed = 0;

  for (const band of bands) {
    if (!band.image) {
      skipped++;
      console.log(`${band.name} — no picture, nothing to move`);
      continue;
    }

    if (isOnCloudinary(band.image)) {
      skipped++;
      console.log(`${band.name} — already on Cloudinary, left untouched`);
      continue;
    }

    if (!write) {
      console.log(`${band.name} — WOULD move ${sourceOf(band.image).kind}: ${band.image}`);
      continue;
    }

    try {
      const before = band.image;
      const bytes = await bytesOf(before);
      const imageUrl = await uploadToCloudinary({
        buffer: bytes,
        mimetype: "image/jpeg",
        originalname: `${band.name}.jpg`,
      });

      await Band.updateOne({ _id: band._id }, { $set: { image: imageUrl } });
      moved++;
      console.log(`${band.name} — moved`);
      console.log(`    before: ${before}`);
      console.log(`    after : ${imageUrl}`);
      // Printed so going back does not need a backup.
      console.log(`    undo  : db.bands.updateOne({ _id: ObjectId("${band._id}") }, { $set: { image: "${before}" } })`);
    } catch (error) {
      failed++;
      console.error(`${band.name} — failed:`, error instanceof Error ? error.message : error);
    }
  }

  console.log(`\nDone. ${moved} moved, ${skipped} skipped, ${failed} failed.`);
  if (!write) console.log("Nothing was written. Add --write to do it for real.");

  await disconnectFromDatabase();
}

migrate().catch(async (error: unknown) => {
  console.error("The migration failed:", error instanceof Error ? error.message : error);
  await disconnectFromDatabase();
  process.exit(1);
});
