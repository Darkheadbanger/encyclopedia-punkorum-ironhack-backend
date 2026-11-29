// The types of a band, used by the Mongoose schema in models/Band.model.ts.

import type { Types } from "mongoose";

export interface AlbumInterface {
  title: string;
  year?: string;
  type?: string;
}

export interface MemberInterface {
  name: string;
  instrument?: string;
  period?: string;
  otherBands?: string[];
}

/** Where a band's data came from. Both kinds can be edited and deleted. */
export type BandSource = "manual" | "musicbrainz";

export interface BandInterface {
  name: string;
  source: BandSource;
  /** Only on an imported band (absent, not null, on a manual one). */
  musicBrainzId?: string;
  country: string;
  location: string;
  status: string;
  formed: string;
  disbanded: string | null;
  genre: string[];
  disambiguation: string;
  image: string | null;
  albums: AlbumInterface[];
  members: MemberInterface[];
  type: string;
  description: string;
  themes: string;
  label: string;
  /** The member who created the band. Absent on the initial data: only an admin can change those. */
  createdBy?: Types.ObjectId;
}

// A band as written in db.json, read by transferFakeDbToMongoDB.ts.
export interface BandFromJsonFileInterface extends Partial<BandInterface> {
  id?: string;
  editable?: boolean;
}
