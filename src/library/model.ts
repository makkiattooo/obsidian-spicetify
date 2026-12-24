/** Library entries: pure mapping, filtering and sorting (unit tested, no DOM). */
import { safeImageUrl, sanitizeText } from "../core/dom.ts";
import { fold } from "../pages/model.ts";
import type { LibCollection, LibSection } from "../state/studio.ts";

export const LIB_SORTS = ["recent", "added", "name", "creator"] as const;
export type LibSort = (typeof LIB_SORTS)[number];
export const LIB_TABS = ["all", "playlist", "album", "artist", "show", "audiobook"] as const;
export type LibTab = (typeof LIB_TABS)[number];

export interface LibItem {
  uri: string; type: string; name: string; by: string; image: string;
  pinned: boolean; own: boolean; canAdd: boolean; rowId: string;
  added: number; played: number;
}
const time = (v: unknown): number => { const n = Date.parse(String(v ?? "")); return Number.isFinite(n) && n > 0 ? n : 0; };

export function toLibItem(x: any): LibItem | null {
  const uri = String(x?.uri ?? "");
  const type = String(x?.type ?? "");
  const name = sanitizeText(x?.name, 300);
  if (!uri || !type || !name) return null;
  const images = Array.isArray(x.images) ? x.images : [];
  return {
    uri, type, name, by: sanitizeText(x.artists?.map((a: any) => a?.name).filter(Boolean).join(", ") || x.owner?.name || x.publisher || x.authorName || "", 200), image: safeImageUrl(images[0]?.url ?? ""),
    pinned: x.pinned === true, own: x.isOwnedBySelf === true, canAdd: x.canAddTo === true, rowId: String(x.rowId ?? ""), added: time(x.addedAt), played: time(x.lastPlayedAt),
  };
}

const inTab = (i: LibItem, tab: LibTab): boolean => tab === "all" || (tab === "playlist" ? i.type === "playlist" || i.type === "folder" || i.type === "collection" : tab === "show" ? i.type === "show" || i.type === "your-episodes" : i.type === tab);
/** Tabs that have something in them, so an account without audiobooks sees no empty tab. */
export const tabsFor = (items: readonly LibItem[]): LibTab[] => LIB_TABS.filter((tab) => tab === "all" || items.some((i) => inTab(i, tab)));

/** Pinned entries always lead, in Spotify's order; the rest follows the chosen order. */
export function arrange(items: readonly LibItem[], o: { tab: LibTab; text: string; sort: LibSort; hidePodcasts: boolean }): LibItem[] {
  const words = fold(o.text).split(/\s+/).filter(Boolean);
  const list = items.filter((i) => inTab(i, o.tab) && !(o.hidePodcasts && o.tab !== "show" && (i.type === "show" || i.type === "your-episodes")) && (!words.length || words.every((w) => fold(`${i.name} ${i.by}`).includes(w))));
  const at = new Map(list.map((x, i) => [x, i]));
  const coll = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
  const lead = (i: LibItem) => (i.type === "collection" ? 0 : i.pinned ? 1 : 2);
  return list.sort((a, b) => {
    const l = lead(a) - lead(b);
    if (l || lead(a) < 2) return l || at.get(a)! - at.get(b)!;
    if (o.sort === "name") return coll.compare(a.name, b.name);
    if (o.sort === "creator") return (a.by ? 0 : 1) - (b.by ? 0 : 1) || coll.compare(a.by, b.by) || coll.compare(a.name, b.name);
    return (o.sort === "added" ? b.added - a.added : Math.max(b.played, b.added) - Math.max(a.played, a.added)) || at.get(a)! - at.get(b)!;
  });
}

/** What only the caller knows about an entry. */
export interface LibFacts { downloaded: (uri: string) => boolean; /** Artists the user listened to most, folded names in order (from Obsidian's own history). */ top: readonly string[]; now: number }
const DAY = 86_400_000;
/** Views by listening. "Never" and "forgotten" follow Spotify's own "last played" date of the entry. */
export function smart(items: readonly LibItem[], kind: string, f: LibFacts): LibItem[] {
  const real = items.filter((i) => i.type !== "folder");
  if (kind === "never") return real.filter((i) => !i.played);
  if (kind === "month") return real.filter((i) => i.played > f.now - 30 * DAY);
  if (kind === "forgotten") return real.filter((i) => i.played > 0 && i.played < f.now - 90 * DAY);
  if (kind === "downloaded") return real.filter((i) => f.downloaded(i.uri));
  if (kind === "own") return real.filter((i) => i.own);
  if (kind === "top") { const at = (i: LibItem) => f.top.indexOf(fold(i.type === "artist" ? i.name : i.by.split(", ")[0])); return real.filter((i) => (i.type === "artist" || i.type === "album") && at(i) >= 0).sort((a, b) => at(a) - at(b)); }
  return [...items];
}
export type LibRow = { kind: "head"; id: string; name: string; count: number; closed: boolean } | { kind: "item"; item: LibItem };
/** The list split into the user's sections. An entry may be in several of them, as in "Recently played" and "Playlists". */
export function sectioned(list: readonly LibItem[], sections: readonly LibSection[], collections: readonly LibCollection[], f: LibFacts, name: (id: string) => string): LibRow[] {
  const by = (t: string) => list.filter((i) => i.type === t), out: LibRow[] = [];
  const push = (id: string, label: string, items: LibItem[], s: LibSection, cap = 0) => {
    const max = s.limit || cap, some = max ? items.slice(0, max) : items;
    if (!some.length) return;
    out.push({ kind: "head", id, name: label, count: items.length, closed: s.collapsed });
    if (!s.collapsed) for (const item of some) out.push({ kind: "item", item });
  };
  for (const s of sections) {
    if (!s.on) continue;
    if (s.id === "collections") { for (const c of collections) push(`c:${c.id}`, c.name, c.uris.map((u) => list.find((i) => i.uri === u)).filter((i): i is LibItem => !!i), s); continue; }
    const items = s.id === "pinned" ? list.filter((i) => i.pinned || i.type === "collection") : s.id === "recent" ? list.filter((i) => i.played).sort((a, b) => b.played - a.played) : s.id === "added" ? list.filter((i) => i.added).sort((a, b) => b.added - a.added)
      : s.id === "playlists" ? by("playlist") : s.id === "albums" ? by("album") : s.id === "artists" ? by("artist") : s.id === "podcasts" ? list.filter((i) => i.type === "show" || i.type === "your-episodes") : s.id === "audiobooks" ? by("audiobook")
      : s.id === "downloaded" ? list.filter((i) => f.downloaded(i.uri)) : s.id === "local" ? list.filter((i) => /local-files/.test(i.type + i.uri)) : by("folder");
    push(s.id, name(s.id), items, s, s.id === "recent" || s.id === "added" ? 8 : 0);
  }
  return out;
}
