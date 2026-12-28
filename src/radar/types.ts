/** Normalised models of Obsidian Radar. Everything here comes from an answer Spotify (or an opted-in source) really gave. */

export interface RadarTrack { uri: string; name: string; no: number; durationMs: number; playable: boolean; explicit: boolean; playcount: number | null; artists: string[] }

export interface RadarUpcoming {
  /** spotify:prerelease:… (the Countdown Page). Never the same id as the album. */
  uri: string;
  /** spotify:album:…, only when Spotify itself links the two. */
  albumUri: string;
  name: string;
  type: string;
  /** ISO instant of the release, "" when Spotify gives none. */
  releaseAt: string;
  precision: string;
  image: string;
  label: string;
  copyright: string;
  tracks: RadarTrack[];
  trackTotal: number;
}

export type ReleaseKind = "album" | "ep" | "single" | "compilation";
export type Edition = "deluxe" | "remix" | "reissue" | "live";

export interface RadarRelease {
  uri: string;
  name: string;
  kind: ReleaseKind;
  /** YYYY, YYYY-MM or YYYY-MM-DD, as precise as Spotify says. */
  date: string;
  image: string;
  label: string;
  tracks: number;
  editions: Edition[];
}

export interface RadarOffer { provider: string; url: string; availability: string; saleType: string; min: number | null; max: number | null; currency: string }

export interface RadarConcert {
  uri: string;
  title: string;
  /** ISO with the venue's own offset. */
  start: string;
  festival: boolean;
  city: string;
  venue: string;
  country: string;
  artists: string[];
}
export interface RadarConcertDetail extends RadarConcert { doorsOpen: string; ageRestriction: string; offers: RadarOffer[]; lat: number | null; lon: number | null }

export type MerchCategory = "vinyl" | "cd" | "clothing" | "accessories" | "other";
export type MerchTag = "signed" | "limited" | "bundle";
export interface RadarMerch {
  id: string;
  name: string;
  description: string;
  image: string;
  /** The price exactly as the store wrote it, then what could be read from it. */
  price: string;
  amount: number | null;
  currency: string;
  url: string;
  category: MerchCategory;
  tags: MerchTag[];
  albumUri: string;
  albumName: string;
}

export interface RadarCity { city: string; country: string; region: string; listeners: number }
export interface RadarStats { listeners: number | null; followers: number | null; rank: number | null; cities: RadarCity[] }

export interface RadarEntity { uri: string; name: string; subtitle: string; image: string }
export interface RadarPick { uri: string; title: string; subtitle: string; comment: string; image: string; type: string }
export interface RadarActivity { pick: RadarPick | null; videos: RadarEntity[]; related: RadarEntity[]; collabs: RadarEntity[]; links: { name: string; url: string }[]; gallery: string[] }

export type Section = "upcoming" | "concerts" | "merch" | "stats" | "releases" | "activity";

export interface RadarOverview {
  uri: string;
  name: string;
  image: string;
  header: string;
  verified: boolean;
  upcoming: RadarUpcoming | null;
  concerts: RadarConcert[];
  /** What Spotify says exists, which can be more than `concerts`. */
  concertTotal: number;
  merch: RadarMerch[];
  releases: RadarRelease[];
  latest: RadarRelease | null;
  releaseTotals: { albums: number; singles: number; compilations: number };
  stats: RadarStats;
  activity: RadarActivity;
  /** Parts of the answer that did not have the expected shape; they are shown as unavailable, not as empty. */
  broken: Section[];
}

export type ChangeType =
  | "prerelease.new" | "prerelease.date" | "release.published" | "release.new"
  | "concert.new" | "concert.changed" | "merch.new" | "merch.price" | "pick.changed" | "stats.changed";

export interface RadarChange {
  /** Stable per thing and kind of change, so seeing it again updates one entry. */
  id: string;
  type: ChangeType;
  entity: string;
  artist: string;
  name: string;
  firstSeen: number;
  lastSeen: number;
  prev: string;
  cur: string;
  source: "spotify";
  read: boolean;
}

export interface StatPoint { at: number; listeners: number | null; followers: number | null; rank: number | null }

export interface RadarSnapshot {
  baselineAt: number;
  pre: { uri: string; albumUri: string; name: string; date: string } | null;
  seenPre: string[];
  concerts: Record<string, string>;
  concertTotal: number;
  /** The whole concert list has been seen once, so an unknown event really is new. */
  concertsFull: boolean;
  merch: Record<string, string>;
  /** Merchandise lists already read once; only items new to a known list are news. */
  merchSources: string[];
  releases: string[];
  pick: string | null;
  stats: StatPoint[];
}
