// Reviews have an owner: a token proves WHO you are, not that the review is yours,
// so modify and delete compare the author with the token first.
// No try/catch: Express 5 sends async errors to the central error handler.

import type { Request, Response } from "express";
import mongoose from "mongoose";
import Band from "../models/Band.model.ts";
import Review from "../models/Review.model.ts";
import { httpError } from "../types/httpError.ts";
import { httpSuccess } from "../types/httpSuccess.ts";

// Only the username is sent, never the email.
const AUTHOR_FIELDS = "username";

// Mass assignment protection: the server sets the author, the id and the dates.
// Otherwise a client could sign a review with someone else's name.
const fromClient = (body: unknown) => {
  const { id, _id, author, createdAt, updatedAt, ...data } = (body ?? {}) as Record<string, unknown>;
  return data;
};

// An invalid id is simply a review that does not exist (404, not a crash).
const findReview = async (id: string | string[]) =>
  mongoose.isValidObjectId(String(id)) ? Review.findById(String(id)) : null;

const notFound = (res: Response) => {
  res.status(httpError.NotFound).json({ error: "Review not found." });
};

// 403, not 401: the request IS authenticated, it is simply not allowed.
const refuse = (res: Response) => {
  res.status(httpError.Forbidden).json({ error: "This review belongs to someone else." });
};

export const getAllReviews = async (req: Request, res: Response) => {
  // ?band=<id> returns the reviews of one band only.
  const band = req.query.band === undefined ? undefined : String(req.query.band);
  if (band !== undefined && !mongoose.isValidObjectId(band)) {
    res.status(httpError.BadRequest).json({ error: `"band" has the wrong type.` });
    return;
  }

  res.json(
    await Review.find(band ? { band } : {})
      .populate("author", AUTHOR_FIELDS)
      .sort({ createdAt: -1, _id: -1 })
  );
};

export const getOneReview = async (req: Request, res: Response) => {
  const review = await findReview(req.params.id);
  if (!review) {
    notFound(res);
    return;
  }
  res.json(await review.populate("author", AUTHOR_FIELDS));
};

export const createReview = async (req: Request, res: Response) => {
  // The band must really exist: the schema only checks the id format.
  const { band: claimed, ...data } = fromClient(req.body);
  const band = String(claimed ?? "");
  if (!mongoose.isValidObjectId(band) || !(await Band.exists({ _id: band }))) {
    res.status(httpError.BadRequest).json({ error: "This review is not about a band we hold." });
    return;
  }

  const review = await Review.create({
    ...data,
    band,
    author: req.payload!.id, // isAuthenticated guarantees the payload
  });
  res.status(httpSuccess.Created).json(await review.populate("author", AUTHOR_FIELDS));
};

export const modifyReview = async (req: Request, res: Response) => {
  const review = await findReview(req.params.id);
  if (!review) {
    notFound(res);
    return;
  }
  if (review.author.toString() !== req.payload!.id) {
    refuse(res);
    return;
  }

  // save() runs the schema validators. The band cannot be changed by an edit.
  const { band, ...data } = fromClient(req.body);
  review.set(data);
  await review.save();
  res.json(await review.populate("author", AUTHOR_FIELDS));
};

export const deleteReview = async (req: Request, res: Response) => {
  const review = await findReview(req.params.id);
  if (!review) {
    notFound(res);
    return;
  }
  if (review.author.toString() !== req.payload!.id) {
    refuse(res);
    return;
  }

  await review.deleteOne(); 
  res.status(httpSuccess.NoContent).end();
};
 