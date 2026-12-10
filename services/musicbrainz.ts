// The MusicBrainz client, used only by the one-time scripts (npm run importMusicBrainzBandsToMongoDB,
// npm run backfill-art). It turns an artist into a Band saved in MongoDB.
// The website never calls MusicBrainz.

import { cp } from "fs";
import type { AlbumInterface, BandInterface, CreateAppOptionsInterface, MemberInterface } from "../types/index.ts";
import { httpError } from "../types/httpError.ts";

const MUSICBRAINZ_URL = "https://musicbrainz.org/ws/2";

// MusicBrainz asks every application to identify itself (set in .env).
const USER_AGENT = process.env.MB_USER_AGENT
  || "EncyclopediaPunkorum/1.0 (student project)";

// MusicBrainz allows about one request per second and answers 503 beyond that.
const RATE_LIMITED = httpError.ServiceUnavailable;
const NOT_FOUND = httpError.NotFound;
const DEFAULT_RETRY_DELAY_MS = 1000;

/** The tag query used to fill the encyclopedia in bulk. */
const PUNK_QUERY = 'tag:"punk" AND type:group';

/** What a lookup must include: the discography, the line-up and the tags. */
const LOOKUP_INCLUDES = "release-groups+artist-rels+tags";

/** Raised when MusicBrainz answers something we cannot use. */
export class MusicBrainzError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "MusicBrainzError";
    this.status = status;
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// What MusicBrainz sends: only the fields we read.

export interface MusicBrainzArtistInterface {
  id: string;
  name: string;
  country?: string;
  type?: string;
  disambiguation?: string;
  tags?: { name: string; count?: number }[];
  // `ended` is false for a band that still exists, and `end` is then absent
  "life-span"?: { begin?: string; end?: string | null; ended?: boolean | null };
  "begin-area"?: { name: string };
  relations?: {
    type: string;
    begin?: string | null;
    end?: string | null;
    attributes?: string[];
    artist?: { id?: string; name: string };
  }[];
  "release-groups"?: {
    id: string;
    title: string;
    "first-release-date"?: string;
    "primary-type"?: string;
    "secondary-types"?: string[];
  }[];
}


const caseInsensitiveFlag  = "i";
const separation = "|";

/** Keeps only the tags that are punk genres (tags are free text: "seen live", "90s"...). */
const PUNK_TAG = new RegExp([
  "punk", "hardcore", "crust", "d-beat", "emo", "screamo", "anarcho", "oi!",
  "grindcore", "powerviolence", "thrashcore", "fastcore", "mincecore", "cybergrind",
  "metalcore", "deathcore", "mathcore", "crossover", "beatdown", "youth crew",
  "straight edge", "deathrock", "psychobilly", "riot grrrl", "queercore",
  "taqwacore", "ska",
].join(separation), caseInsensitiveFlag );

/** MusicBrainz release types translated into ours. */
const RELEASE_TYPES: Record<string, string> = {
  Album: "Full-length",
  EP: "EP",
  Single: "Single",
  Demo: "Demo",
  Live: "Live album",
  Compilation: "Compilation",
  Bootleg: "Bootleg",
  Split: "Split",
  Video: "Video",
};

const MEMBER_RELATION = "member of band";
const MIN_YEAR = 1950; // same limit as the Band schema (models/Band.model.ts)
const MAX_GENRES = 20;

/** How far down the tag list a punk tag may sit and still count. */
const MAIN_TAGS = 3;

/** Contains "punk" but is not punk (post-punk brings U2 and The Smiths). */
const ADJACENT_TAGS = new RegExp(`^(${[
  "post-punk", "post-punk revival", "new wave", "no wave",
  "gothic rock", "goth rock", "pub rock", "dance-punk",
  "punk blues",      // Nick Cave
  "ska", "2 tone",   // Madness: 2 Tone ska came out of the punk scene, but is not punk
].join("|")})$`, "i");

/** Simplifies a name so "The Misfits" and "Misfits" are seen as the same band. */
export const comparableName = (name: string) =>
  name
    // removes accents
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    // MusicBrainz writes "Cap’n Jazz" and "blink‐182" with typographic punctuation
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[‐-―]/g, "-")
    .trim()
    .toLowerCase()
    .replace(/^(the|los|les|die|el)\s+/, "");

/** Is this really a punk band? A punk tag must be among its 3 most voted tags. */
export const looksPunk = (artist: MusicBrainzArtistInterface) => {
  const main = [...(artist.tags ?? [])]
    .sort((one, other) => (other.count ?? 0) - (one.count ?? 0))
    .slice(0, MAIN_TAGS);

  return main.some((tag) => PUNK_TAG.test(tag.name) && !ADJACENT_TAGS.test(tag.name.trim()));
};

/** Keeps only the year ("1981-05-12" -> "1981"); an impossible year becomes "". */
const toYear = (date?: string | null) => {
  const year = date?.slice(0, 4) ?? "";
  if (!/^\d{4}$/.test(year)) return "";
  const asNumber = Number(year);
  if (asNumber < MIN_YEAR || asNumber > new Date().getFullYear() + 1) return "";
  return year;
};

/** A member's years: "1977-1984", or "1977-" if still in the band. */
export const toPeriod = (begin: string, end: string) => {
  if (begin) return `${begin}-${end}`;
  return end;
};

const toGenres = (tags: MusicBrainzArtistInterface["tags"]) => {
  const punk = (tags ?? [])
    .filter((tag) => PUNK_TAG.test(tag.name))
    // most voted first
    .sort((one, other) => (other.count ?? 0) - (one.count ?? 0))
    .map((tag) => tag.name.toLowerCase().trim());

  return [...new Set(punk)].slice(0, MAX_GENRES);
};

const toAlbums = (releases: MusicBrainzArtistInterface["release-groups"]): AlbumInterface[] =>
  (releases ?? []).map((release) => {
    // A secondary type ("Live", "Demo") is more precise than the primary one.
    const raw = release["secondary-types"]?.[0] ?? release["primary-type"];
    return {
      title: release.title,
      year: toYear(release["first-release-date"]),
      type: raw ? RELEASE_TYPES[raw] ?? raw : "Unknown",
    };
  });

/** The address of an album sleeve on the Cover Art Archive (500px). */
const coverArtUrl = (releaseGroupId: string) =>
  `https://coverartarchive.org/release-group/${releaseGroupId}/front-500`;

/** All possible sleeves for the band picture, oldest studio album first. */
export const coverArtCandidates = (releases: MusicBrainzArtistInterface["release-groups"]) => {
  if (!releases?.length) return [];

  const byDate = [...releases].sort((one, other) =>
    (one["first-release-date"] ?? "9999").localeCompare(other["first-release-date"] ?? "9999"));

  const isStudioAlbum = (release: (typeof byDate)[number]) =>
    release["primary-type"] === "Album" && !release["secondary-types"]?.length;

  return [...byDate.filter(isStudioAlbum), ...byDate.filter((release) => !isStudioAlbum(release))]
    .map((release) => coverArtUrl(release.id));
};

/** The quick path used at ingestion: the best candidate, unverified. */
const toImage = (releases: MusicBrainzArtistInterface["release-groups"]) =>
  coverArtCandidates(releases)[0] ?? null;

const toMembers = (relations: MusicBrainzArtistInterface["relations"]): MemberInterface[] =>
  (relations ?? [])
    .filter((relation) => relation.type === MEMBER_RELATION && relation.artist?.name)
    .map((relation) => ({
      name: relation.artist!.name,
      instrument: (relation.attributes ?? []).join(", "),
      period: toPeriod(toYear(relation.begin), toYear(relation.end)),
    }));

const toStatus = (lifeSpan: MusicBrainzArtistInterface["life-span"]) => {
  if (!lifeSpan) return "Unknown"; // MusicBrainz knows nothing: do not guess
  // `ended` and `end` are two separate fields over there, and some artists carry
  // an end date with `ended` left unset. An end date is an end: without this the
  // import would build a band that is Active and disbanded at once, which the Band
  // model now refuses — rightly, since the band page would print both side by side.
  return lifeSpan.ended || lifeSpan.end ? "Split-up" : "Active";
};

// fetch is a parameter so the tests never call the real MusicBrainz.

export const createMusicBrainzClient = ({
  fetchImpl = fetch,
  retryDelayMs = DEFAULT_RETRY_DELAY_MS,
}: CreateAppOptionsInterface = {}) => {
  // A 503 means "too fast": wait and try once more. Other errors are not retried.
  const get = async (path: string, params: Record<string, string>) => {
    const url = `${MUSICBRAINZ_URL}/${path}?${new URLSearchParams({ ...params, fmt: "json" })}`;
    const call = () => fetchImpl(url, { headers: { "User-Agent": USER_AGENT } });

    let response: Response;
    try {
      response = await call();
      if (response.status === RATE_LIMITED) {
        await wait(retryDelayMs);
        response = await call();
      }
    } catch (error) {
      console.error("MusicBrainz is unreachable:", error);
      throw new MusicBrainzError("MusicBrainz could not be reached.", httpError.BadGateway);
    }

    if (response.status === NOT_FOUND) {
      throw new MusicBrainzError("MusicBrainz does not know this band.", httpError.NotFound);
    }
    if (!response.ok) {
      throw new MusicBrainzError("MusicBrainz refused the request.", httpError.BadGateway);
    }

    return response.json();
  };

  return {
    /** Artists matching what someone typed. Search results carry no discography. */
    async searchArtists(query: string, limit = 25): Promise<MusicBrainzArtistInterface[]> {
      const body = await get("artist", { query, limit: String(limit) });
      return (body as { artists?: MusicBrainzArtistInterface[] }).artists ?? [];
    },

    /** Punk bands by tag, for the bulk ingestion. */
    async searchPunkBands(limit = 100, offset = 0): Promise<MusicBrainzArtistInterface[]> {
      const body = await get("artist", {
        query: PUNK_QUERY,
        limit: String(limit),
        offset: String(offset),
      });
      return (body as { artists?: MusicBrainzArtistInterface[] }).artists ?? [];
    },

    /** One artist, with everything a band page needs. */
    async getArtist(musicBrainzId: string): Promise<MusicBrainzArtistInterface> {
      return await get(`artist/${musicBrainzId}`, { inc: LOOKUP_INCLUDES }) as MusicBrainzArtistInterface;
    },

    /** Follows the redirects once, so the page loads the picture faster. */
    async resolveArtwork(url: string | null): Promise<string | null> {
      if (!url) return url;

      try {
        const response = await fetchImpl(url, { method: "HEAD", redirect: "follow" });
        return response.ok && response.url ? response.url : url;
      } catch {
        return url;
      }
    },
  };
};

export type MusicBrainzClient = ReturnType<typeof createMusicBrainzClient>;

/** One MusicBrainz artist, as a Band ready to be saved. */
export const toBandFields = (artist: MusicBrainzArtistInterface): BandInterface => {
  const name = artist.name?.trim();
  if (!name) throw new Error("A MusicBrainz artist with no name is not a band.");

  const lifeSpan = artist["life-span"];

  return {
    name,
    source: "musicbrainz",
    musicBrainzId: artist.id,
    country: artist.country ?? "",
    location: artist["begin-area"]?.name ?? "",
    status: toStatus(lifeSpan),
    formed: toYear(lifeSpan?.begin),
    disbanded: toYear(lifeSpan?.end) || null,
    genre: toGenres(artist.tags),
    disambiguation: artist.disambiguation ?? "",
    // MusicBrainz holds no photographs; the Cover Art Archive holds the sleeves.
    image: toImage(artist["release-groups"]),
    albums: toAlbums(artist["release-groups"]),
    members: toMembers(artist.relations),
    type: artist.type ?? "Group",
    description: "",
    themes: "",
    label: "",
  };
};

/** Finds our band among the search results (same name only, to avoid a wrong picture). */
export const pickBestMatch = (name: string, artists: MusicBrainzArtistInterface[]) =>
  artists.find((artist) => comparableName(artist.name) === comparableName(name));
