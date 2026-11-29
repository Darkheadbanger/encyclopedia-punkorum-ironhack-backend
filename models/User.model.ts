// The User model. The password is never stored in clear text: see the hook below.

import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import "../db/strict-types.ts"; // rejects { email: 42 } instead of casting it to "42"
import type { UserInterface } from "../types/index.ts";

const MIN_PASSWORD = 8;
const SALT_ROUNDS = 10;

// Deliberately simple: something@something.extension, with no spaces.
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema<UserInterface>({
  email: {
    type: String,
    required: [true, "An email is required."],
    unique: true, // creates a unique index in Mongo: no two accounts share an email
    lowercase: true,
    trim: true,
    match: [EMAIL_REGEX, "This email is not valid."],
  },
  password: {
    type: String,
    required: [true, "A password is required."],
    minlength: [MIN_PASSWORD, `The password must be at least ${MIN_PASSWORD} characters long.`],
  },
  username: {
    type: String,
    required: [true, "A username is required."],
    trim: true,
  },
  // Never set by signup: an admin is named directly in the database.
  role: {
    type: String,
    enum: ["member", "admin"],
    default: "member",
  },
}, {
  timestamps: true, // adds createdAt and updatedAt automatically

  // "_id" becomes "id", and the password hash is never sent in a response.
  toJSON: {
    virtuals: true,
    versionKey: false,
    transform: (document, { _id, password, ...object }) => ({ id: _id.toString(), ...object }),
  },
});

// Hashes the password with bcrypt before saving. Here and not in the route, so no
// code can save a clear-text password. Validation runs first, on the typed password.
userSchema.pre("save", async function hashPassword() {
  // Without this check, changing an email would re-hash an already hashed password.
  if (!this.isModified("password")) return;

  const salt = await bcrypt.genSalt(SALT_ROUNDS);
  this.password = await bcrypt.hash(this.password, salt);
});

export default mongoose.model<UserInterface>("User", userSchema);
