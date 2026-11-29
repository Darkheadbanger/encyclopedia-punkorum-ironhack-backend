// The MongoDB connection, opened by server.ts before the port.

import mongoose from "mongoose";

const DEFAULT_URI = "mongodb://127.0.0.1:27017/encyclopedia-punkorum";

// Read when called, not when imported, so the tests can change it.
const mongoUri = () => process.env.MONGODB_URI || DEFAULT_URI;

export async function connectToDatabase() {
  const connection = await mongoose.connect(mongoUri());
  console.log(`Connected to MongoDB: ${connection.connections[0].name}`);
  return connection;
}

export async function disconnectFromDatabase() {
  await mongoose.disconnect();
}
