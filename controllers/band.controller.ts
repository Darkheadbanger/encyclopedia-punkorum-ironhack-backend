// No try/catch: Express 5 sends async errors to the central error handler.

import type { Request, Response } from "express";
import Band from "../models/Band.model.ts";
import Review from "../models/Review.model.ts";
import User from "../models/User.model.ts";
import { httpError } from "../types/httpError.ts";
import { httpSuccess } from "../types/httpSuccess.ts";

export const getAllBands = async (req: Request, res: Response) => {
  res.json(await Band.find().sort({ createdAt: -1, _id: -1 }));
};

export const getOneBand = async (req: Request, res: Response) => {
  const band = await Band.findById(req.params.id);
  if (!band) {
    res.status(httpError.NotFound).json({ error: "Band not found." });
    return;
  }
  res.json(band);
};

// Mass assignment protection: the server owns the id, the source, the author and
// the dates. A fake createdAt in 2099 would keep a band at the top of the list forever.
//
// The names above are not enough on their own. A key starting with "$" is a Mongo
// operator, not a field: { "$set": { "createdBy": "..." } } matches none of them, so
// it survives the line below and reaches findByIdAndUpdate as a real operator. That
// hands the band to someone else and skips the pre("findOneAndUpdate") check, which
// reads the update's own keys. Dropping every "$" key closes both at once.
const fromClient = (body: unknown) => {
  const { id, _id, source, musicBrainzId, createdBy, createdAt, updatedAt, ...data } =
    (body ?? {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(data).filter(([key]) => !key.startsWith("$")));
};

export const createBand = async (req: Request, res: Response) => {
  const band = await Band.create({ ...fromClient(req.body), createdBy: req.payload!.id });
  res.status(httpSuccess.Created).json(band);
};

// Only the member who created the band, or an admin, may change it. The bands of
// the initial data have no createdBy, so only an admin can change them.
// The role is read from the database, not from the token: a token lives 7 days.
const findBandYouMayChange = async (req: Request, res: Response) => {
  const band = await Band.findById(req.params.id);
  if (!band) {
    res.status(httpError.NotFound).json({ error: "Band not found." });
    return null;
  }

  const user = await User.findById(req.payload!.id);
  if (!user) {
    res.status(httpError.Unauthorized).json({ error: "Token missing or invalid." });
    return null;
  }

  const isAuthor = band.createdBy?.equals(user._id) ?? false;
  if (!isAuthor && user.role !== "admin") {
    // 403, not 401: the request IS authenticated, the band is simply not yours.
    res.status(httpError.Forbidden).json({ error: "This band belongs to someone else." });
    return null;
  }
  return band;
};

export const modifyBand = async (req: Request, res: Response) => {
  const allowed = await findBandYouMayChange(req, res);
  if (!allowed) return;

  const data = fromClient(req.body);
  const band = await Band.findByIdAndUpdate(allowed._id, data, {
    returnDocument: "after",
    runValidators: true, // Mongoose only validates on create otherwise
  });
  if (!band) {
    res.status(httpError.NotFound).json({ error: "Band not found." });
    return;
  }
  res.json(band);
};

export const deleteBand = async (req: Request, res: Response) => {
  const allowed = await findBandYouMayChange(req, res);
  if (!allowed) return;

  const band = await Band.findByIdAndDelete(allowed._id);
  if (!band) {
    res.status(httpError.NotFound).json({ error: "Band not found." });
    return;
  }

  // Delete its reviews too, so none is left pointing at a missing band.
  await Review.deleteMany({ band: band._id });

  res.status(httpSuccess.NoContent).end();
};
