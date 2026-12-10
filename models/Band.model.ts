// The Band model. The validation rules live in the schema, so every write through
// the model is checked, even if a controller forgets to.

import mongoose from "mongoose";
import "../db/strict-types.ts"; // rejects { name: 42 } instead of casting it to "42"
import type { AlbumInterface, BandInterface, MemberInterface } from "../types/index.ts";

const MAX_NAME = 200;
const MAX_TEXT = 500;
const MAX_LIST = 100;
const MAX_DESCRIPTION = 20000;

const nextYear = new Date().getFullYear() + 1;
const beforePunkWasBorn = 1950;
// A plausible year: 4 digits, between 1950 and next year.
const validYear = {
  validator: (value: string | null | undefined) => {
    if (value == null || value === "") return true; // the field is optional
    if (!/^\d{4}$/.test(value)) return false; // ! 1997 or 2005
    return Number(value) >= beforePunkWasBorn && Number(value) <= nextYear;
  },
  message: (props: { value: unknown }) => `"${props.value}" is not a plausible year (${beforePunkWasBorn}-${nextYear}).`,
};

const shortList = {
  validator: (list: unknown[] | undefined) => !list || list.length <= MAX_LIST,
  message: `A list cannot hold more than ${MAX_LIST} entries.`,
};

// Albums and members are embedded: they are never read without their band.
const albumSchema = new mongoose.Schema<AlbumInterface>({
  title: { type: String, required: true, trim: true, maxlength: MAX_TEXT },
  year: { type: String, trim: true, validate: validYear },
  type: { type: String, trim: true, maxlength: MAX_TEXT },
}, { _id: false });

const memberSchema = new mongoose.Schema<MemberInterface>({
  name: { type: String, required: true, trim: true, maxlength: MAX_TEXT },
  instrument: { type: String, trim: true, maxlength: MAX_TEXT },
  period: { type: String, trim: true, maxlength: MAX_TEXT },
  otherBands: { type: [String], default: undefined, validate: shortList },
}, { _id: false });

const bandSchema = new mongoose.Schema<BandInterface>({
  name: {
    type: String,
    required: [true, "A band needs a name."],
    trim: true,
    maxlength: [MAX_NAME, `The name must be shorter than ${MAX_NAME} characters.`],
  },
  country: { type: String, trim: true, maxlength: MAX_TEXT, default: "" },
  location: { type: String, trim: true, maxlength: MAX_TEXT, default: "" },
  status: { type: String, trim: true, maxlength: MAX_TEXT, default: "" },
  formed: { type: String, trim: true, validate: validYear, default: "" },
  disbanded: { type: String, trim: true, validate: validYear, default: null },
  genre: { type: [String], default: [], validate: shortList },
  disambiguation: { type: String, trim: true, maxlength: MAX_TEXT, default: "" },
  image: { type: String, trim: true, default: null },
  albums: { type: [albumSchema], default: [], validate: shortList },
  members: { type: [memberSchema], default: [], validate: shortList },
  type: { type: String, trim: true, maxlength: MAX_TEXT, default: "Group" },
  description: { type: String, trim: true, maxlength: MAX_DESCRIPTION, default: "" },
  themes: { type: String, trim: true, maxlength: MAX_TEXT, default: "" },
  label: { type: String, trim: true, maxlength: MAX_TEXT, default: "" },

  // Where the band comes from. Set by the server only, never by the client.
  source: {
    type: String,
    enum: ["manual", "musicbrainz"],
    default: "manual",
  },
  // Unique, so the import script never adds the same band twice. No default:
  // a sparse index skips missing fields, but two nulls would collide.
  musicBrainzId: {
    type: String,
    trim: true,
    maxlength: MAX_TEXT,
    unique: true,
    sparse: true,
  },
  // Who created the band. Set by the server from the token, never by the client.
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
}, {
  timestamps: true, // adds createdAt and updatedAt automatically

  // The JSON sent to the frontend has "id" instead of "_id", and no "__v".
  toJSON: {
    virtuals: true,
    versionKey: false,
    transform: (document, { _id, ...object }) => ({ id: _id.toString(), ...object }),
  },
});

// A band that is still playing cannot have a year it broke up. The two fields say
// opposite things, and nothing else in the application would notice: the band page
// would simply print "Status: Active" and "Years active: 1977 - 2015" side by side.
const ACTIVE = "Active";
const CONTRADICTION = "A band that is still active cannot have a year it disbanded.";

const contradicts = (status: unknown, disbanded: unknown) =>
  status === ACTIVE && typeof disbanded === "string" && disbanded.trim() !== "";

/** A ValidationError by hand, so app.ts answers 400 with our message. */
const contradictionError = () => {
  const error = new mongoose.Error.ValidationError();
  error.addError(
    "disbanded",
    new mongoose.Error.ValidatorError({ path: "disbanded", message: CONTRADICTION }),
  );
  return error;
};

// POST, and any other .save(): both fields are on the document, so we read them there.
bandSchema.pre("validate", function () {
  if (contradicts(this.status, this.disbanded)) {
    this.invalidate("disbanded", CONTRADICTION);
  }
});

// PUT: findByIdAndUpdate never builds a document, so the hook above never runs.
// An update may also carry only one of the two fields, so the missing one is read
// from the band as it stands.
bandSchema.pre("findOneAndUpdate", async function () {
  const update = this.getUpdate() as Record<string, unknown> | null;
  if (!update) return;

  const current = await this.model
    .findOne(this.getQuery())
    .lean<{ status?: string; disbanded?: string | null } | null>();

  const status = "status" in update ? update.status : current?.status;
  const disbanded = "disbanded" in update ? update.disbanded : current?.disbanded;

  if (contradicts(status, disbanded)) throw contradictionError();
});

export default mongoose.model<BandInterface>("Band", bandSchema);
