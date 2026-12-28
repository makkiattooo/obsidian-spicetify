/** Answers in the shapes a live client gave, cut down to what Radar reads. */
import type { KV } from "../../src/state/store.ts";

export const album = (id: string, name: string, year: number) => ({ uri: `spotify:album:${id}`, name, type: "ALBUM", date: { year, month: 3, day: 4, precision: "DAY" }, tracks: { totalCount: 10 }, coverArt: { sources: [] } });
export const concert = (id: string, start = "2027-02-01T20:00:00+01:00", extra: Record<string, unknown> = {}) => ({
  data: { uri: `spotify:concert:${id}`, title: `Show ${id}`, startDateIsoString: start, location: { city: "Warsaw", name: "Hall", country: "PL" }, artists: { items: [{ data: { profile: { name: "Test Artist" } } }] }, ...extra },
});
export const product = (id: string, name: string, price: string) => ({ uri: `spotify:merch:${id}`, nameV2: name, price, url: `https://shop.spotify.com/p/${id}`, image: { sources: [] } });
export const preRelease = (date = "2027-01-14T23:00:00Z") => ({
  uri: "spotify:prerelease:PRE1",
  releaseDate: { isoString: date, precision: "MINUTE" },
  preReleaseContent: {
    name: "Next", type: "ALBUM", uri: "spotify:album:ALB9", coverArt: { sources: [] },
    tracks: { totalCount: 12, items: [
      { track: { uri: "spotify:track:T1", name: "One", duration: { totalMilliseconds: 1000 }, playability: { playable: true } } },
      { track: { uri: "spotify:track:T2", name: "Two", duration: { totalMilliseconds: 0 }, playability: { playable: false } } },
    ] },
  },
});
export const overview = (patch: Record<string, unknown> = {}) => ({
  artistUnion: {
    uri: "spotify:artist:AAAAAAAAAAAAAAAAAAAAAA",
    profile: { name: "Test Artist" },
    preRelease: preRelease(),
    goods: { concerts: { totalCount: 36, items: [concert("c1")] }, merch: { items: [product("1", "Shirt", "30,00 USD")] } },
    discography: { latest: album("ALB1", "Latest", 2026), albums: { totalCount: 1, items: [{ releases: { items: [album("ALB1", "Latest", 2026)] } }] } },
    stats: { monthlyListeners: 1000, followers: 50, worldRank: 0, topCities: { items: [{ city: "Warsaw", country: "PL", numberOfListeners: 10 }] } },
    ...patch,
  },
});
export function memoryKv(): KV {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
}
