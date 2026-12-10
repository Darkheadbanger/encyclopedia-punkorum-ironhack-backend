// The Review model. Unlike albums, a review has its own collection: it is also
// read without its band ("latest reviews"), and it belongs to its author.
// It references one user (author) and one band.

import mongoose from "mongoose";
import "../db/strict-types.ts"; // rejects { rating: "5" } instead of casting it to 5
import type { ReviewInterface } from "../types/index.ts";

const MIN_CONTENT = 10;
const MAX_CONTENT = 5000;
const MIN_RATING = 1;
const MAX_RATING = 5;

const reviewSchema = new mongoose.Schema<ReviewInterface>({
  content: {
    type: String,
    required: [true, "A review needs something to say."],
    trim: true,
    minlength: [MIN_CONTENT, `A review must be at least ${MIN_CONTENT} characters long.`],
    maxlength: [MAX_CONTENT, `A review must be shorter than ${MAX_CONTENT} characters.`],
  },
  rating: {
    type: Number,
    required: [true, "A review needs a rating."],
    min: [MIN_RATING, `The lowest rating is ${MIN_RATING}.`],
    max: [MAX_RATING, `The highest rating is ${MAX_RATING}.`],
    // min/max alone would accept 3.7 stars.
    validate: {
      validator: Number.isInteger,
      message: "A rating is a whole number of stars.",
    },
  },
  // Set by the server from the token, never by the client.
  author: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: [true, "A review needs an author."],
  },
  band: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Band",
    required: [true, "A review is about a band."],
  },
}, {
  timestamps: true, // adds createdAt and updatedAt automatically

  // "_id" becomes "id" in the JSON, like the other models.
  toJSON: {
    virtuals: true,
    versionKey: false,
    transform: (document, { _id, ...object }) => ({ id: _id.toString(), ...object }),
  },
});

// Reviews are usually read for one band, newest first: this index makes it fast.
reviewSchema.index({ band: 1, createdAt: -1 });

// One review per member and per band. Without this, the same account could post
// twenty five-star reviews of its own band and move the average on its own: the
// average is only worth reading if each member counts once. Mongo enforces it,
// not the controller, so two requests arriving at the same instant cannot slip
// through the gap between a check and an insert.
reviewSchema.index({ band: 1, author: 1 }, { unique: true });

export default mongoose.model<ReviewInterface>("Review", reviewSchema);
