// Shared test harness: a real MongoDB, started in memory.
//
// Schema validation, ObjectId casting and query behaviour are therefore the genuine
// ones — the database layer is never mocked.

import { beforeAll, afterAll } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

// Tests never use the real signing secret.
process.env.TOKEN_SECRET ??= "test-secret-not-used-anywhere-else";

let mongo: MongoMemoryServer;

// mongod is given 10 seconds to boot by default, which is its own limit and not the
// 120 seconds below. On a loaded laptop it sometimes needs more, and the whole file
// then fails for a reason that has nothing to do with the code.
const BOOT_TIME = 60_000; // 60 seconds

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ instance: { launchTimeout: BOOT_TIME } });
  await mongoose.connect(mongo.getUri());
}, 120_000); // the very first run downloads the mongod binary

afterAll(async () => {
  await mongoose.disconnect();
  // `?.` because an instance that never started is nothing to stop: without it the
  // real error is buried under "Cannot read properties of undefined".
  await mongo?.stop();
});
