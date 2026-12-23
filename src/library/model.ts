/** Library entries: pure mapping, filtering and sorting (unit tested, no DOM). */
import { safeImageUrl, sanitizeText } from "../core/dom.ts";
import { fold } from "../pages/model.ts";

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
