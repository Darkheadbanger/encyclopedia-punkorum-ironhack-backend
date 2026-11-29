// Starts the server. "dotenv/config" must be imported first: app.ts reads process.env.

import "dotenv/config";
import { createApp } from "./app.ts";
import { tokenSecret } from "./config/jwt.ts";
import { connectToDatabase } from "./db/index.ts";

const PORT = process.env.PORT || 3001;

// No secret, no start: otherwise the first login would fail with a 500.
tokenSecret();

// Connect to MongoDB before opening the port: no database, no server.
try {
  await connectToDatabase();
} catch (error) {
  console.error("Could not connect to MongoDB:", error instanceof Error ? error.message : error);
  process.exit(1);
}

const app = createApp();

const server = app.listen(PORT, () => {
  console.log(`Encyclopedia Punkorum API on port ${PORT}`);
  // Logged because a wrong FRONTEND_URL only shows up as a CORS error in the browser.
  console.log(`Accepting browser requests from ${process.env.FRONTEND_URL ?? "http://localhost:5173"}`);
});

// On stop (Render, Ctrl+C), let the current requests finish before exiting.
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    console.log(`${signal} received, shutting down.`);
    server.close(() => process.exit(0));
  });
}
