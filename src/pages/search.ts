/** Search results. An answer is only shown while its question is still the one being asked. */
import { h, replace, setAttr } from "../core/dom.ts";
import { formatNumber } from "../core/format.ts";
import { icon } from "../icons/index.ts";
import { locale, t } from "../i18n/index.ts";
import { Button, IconButton, openPanel, Switch } from "../components/ui.ts";
import type { SpotifyEntity } from "../platform/spotify.ts";
import { SEARCH_SECTIONS, TRACK_COLUMNS, type SearchSection } from "../state/config.ts";
import { SEARCH_KINDS, SEARCH_PAGE, searchAll, searchKind, type SearchAnswer, type SearchKind } from "./find.ts";
import { DEFAULT_SORT, type Row, type Stats } from "./model.ts";
import { TrackList, type ListOptions } from "./list.ts";
import { membership } from "../playlists/membership.ts";
import { openRowMenu, pickPlaylist, setSaved } from "./actions.ts";
import { card, cardGrid, section } from "./cards.ts";
import type { PageContext, Target } from "./view.ts";

type Tab = SearchKind | "all";
/** The chosen kind survives a new query, as long as the search page stays open. */
export function mountSearch(ctx: PageContext): (t: Target) => boolean {
  const { platform, store, history, scope, root } = ctx;
  let q = ctx.uri.slice("spotify:search:".length), tab: Tab = "all", seq = 0, answer: SearchAnswer | null = null, stats: Stats = new Map();
  let rows: Row[] = [], cards: SpotifyEntity[] = [], total = 0, next = 0, busy = false;
  const likes = new Map<string, boolean>();
  const context = () => `spotify:search:${encodeURIComponent(q)}`;
  const columns = Object.fromEntries(TRACK_COLUMNS.map((k) => [k, ["index", "cover", "album", "lists", "duration"].includes(k)])) as ListOptions["columns"];
  const opts = (): ListOptions => ({ layout: "classic", density: store.get().listDensity, album: false, reorder: false, columns });
  const list = new TrackList(root, opts(), {
    membership: membership(platform), onLists: (rows, anchor) => pickPlaylist(anchor, ctx, rows.map((r) => r.uri)),
    stats: () => stats, liked: (u) => likes.get(u) ?? null, sort: () => DEFAULT_SORT, onSort: () => {},
    playing: () => { const s = platform.snapshot(); return s.track ? { uri: s.track.uri, paused: s.isPaused } : null; },
    onPlay: (r) => {
      const s = platform.snapshot();
      if (s.track?.uri === r.uri && s.contextUri === context()) { platform.togglePlay(); return; }
      const all = shownRows();
      void platform.playList(context(), all, { uri: r.uri, index: all.indexOf(r) }).then((ok) => { if (!ok) platform.notify(t("page.playFailed"), true); });
    },
    onLike: (r) => void setSaved(ctx, [r.uri], likes.get(r.uri) !== true).then(() => readLikes([r], true)),
    onMenu: (sel, e) => openRowMenu(ctx, sel, e, { liked: (u) => likes.get(u) ?? null }),
    onLink: (u) => { const p = platform.uriToPath(u); if (p) platform.navigate(p); },
    onMove: () => {}, onRemove: () => {}, onVisible: (r) => void readLikes(r), onSelection: () => {},
  });
  scope.add(() => list.dispose());
  const shownRows = (): Row[] => (tab === "tracks" ? rows : answer?.kinds.tracks.rows.slice(0, 5) ?? []);
  async function readLikes(r: Row[], again = false): Promise<void> {
    const want = r.map((x) => x.uri).filter((u) => again || !likes.has(u));
    const got = want.length ? await platform.savedStatus(want) : null;
    if (!got || scope.isDisposed) return;
    want.forEach((u, i) => likes.set(u, got[i]));
    list.paintStates();
  }

  const title = h("h1", { class: "ob-find-h" }), chips = h("div", { class: "ob-page-chips", role: "tablist", "aria-label": t("find.kinds") }), body = h("div", { class: "ob-find-body", "aria-live": "off" }), status = h("p", { class: "ob-sr", role: "status" });
  const wide = IconButton("grid", t("find.asCards"), () => { store.update({ searchLayout: store.get().searchLayout === "cards" ? "list" : "cards" }); }, { size: 20, className: "ob-page-ic" });
  const setup = IconButton("tune", t("find.sections"), () => sections(), { size: 20, className: "ob-page-ic" });
  replace(root, h("header", { class: "ob-find-head" }, title, h("div", { class: "ob-find-tools" }, chips, wide, setup)), status, body);

  const visible = (): SearchSection[] => store.get().searchSections;
  const pick = (k: Tab): void => { if (tab === k) return; tab = k; root.scrollTop = 0; paint(); if (k !== "all") startKind(); };
  function paintHead(): void {
    title.textContent = t("find.title", { q });
    const kinds = SEARCH_KINDS.filter((k) => k === "videos" || !answer || answer.kinds[k].total);
    replace(chips, ...(["all", ...kinds] as Tab[]).map((k) => h("button", { type: "button", role: "tab", "aria-selected": String(k === tab), class: `ob-chip2${k === tab ? " is-on" : ""}`, onClick: () => pick(k) }, t(`find.kind.${k}`))));
    const cardsOn = store.get().searchLayout === "cards";
    setAttr(wide, "aria-pressed", String(cardsOn));
    wide.classList.toggle("is-on", cardsOn);
  }
  /** Which groups appear under "All", and in which order. */
  function sections(): void {
    const box = h("div", { class: "ob-find-order" });
    const draw = () => {
      const on = visible(), all = [...on, ...SEARCH_SECTIONS.filter((k) => !on.includes(k))];
      const set = (l: SearchSection[]) => { store.update({ searchSections: l }); draw(); };
      replace(box, ...all.map((k) => {
        const i = on.indexOf(k), move = (by: number) => { const l = [...on]; l.splice(i + by, 0, l.splice(i, 1)[0]); set(l); };
        return h("div", { class: "ob-find-row" }, h("span", null, t(`find.kind.${k}`)),
          IconButton("up", t("find.up"), () => move(-1), { size: 20, disabled: i < 1 }), IconButton("down", t("find.down"), () => move(1), { size: 20, disabled: i < 0 || i === on.length - 1 }),
          Switch(i >= 0, t(`find.kind.${k}`), (v) => set(v ? [...on, k] : on.filter((x) => x !== k))));
      }));
    };
    draw();
    openPanel(setup, box, { label: t("find.sections"), width: 300 });
  }

  const group = (items: SpotifyEntity[], n?: number): HTMLElement => (store.get().searchLayout === "cards" ? cardGrid(ctx, items, n ? { rows: 1 } : {}) : h("div", { class: "ob-find-list" }, ...items.slice(0, n ?? items.length).map((e) => card(ctx, e))));
  function paint(): void {
    paintHead();
    if (tab !== "all") { paintKind(); return; }
    if (!answer) return;
    const a = answer, first = a.top[0], kinds = visible().filter((k) => a.kinds[k].total);
    if (!first && !kinds.length) { empty(); return; }
    const more = (k: SearchKind) => (a.kinds[k].total > 5 ? h("button", { type: "button", class: "ob-plink", onClick: () => pick(k) }, t("page.showAll")) : null);
    const best = first ? section("best", t("find.best"), h("div", { class: "ob-find-best" }, card(ctx, first, { tag: t(`find.type.${first.type}`) }), h("div", { class: "ob-find-list" }, ...a.top.slice(1, 5).map((e) => card(ctx, e, { tag: t(`find.type.${e.type}`) }))))) : null;
    replace(body, best, ...kinds.map((k) => section(k, t(`find.kind.${k}`), k === "tracks" ? list.el : group(a.kinds[k].cards, 8), more(k))));
    if (kinds.includes("tracks")) { list.setOptions(opts()); list.setRows(a.kinds.tracks.rows.slice(0, 5)); }
  }
  function empty(): void { replace(body, h("div", { class: "ob-page-empty" }, icon("search", { size: 32 }), h("strong", null, t("find.none", { q })), h("span", null, t("find.noneHint")))); }
  function failed(retry: () => void): void { replace(body, h("div", { class: "ob-page-empty", role: "alert" }, icon("info", { size: 32 }), h("strong", null, t("find.failed")), Button(t("retry"), () => { platform.remote.allowRetry("find:"); retry(); }))); }

  function paintKind(): void {
    if (!rows.length && !cards.length) { if (!busy) empty(); return; }
    if (tab === "tracks") { if (list.el.parentElement !== body) replace(body, list.el); list.setOptions(opts()); list.setRows(rows); }
    else replace(body, group(cards));
  }
  function startKind(): void {
    // the first answer already holds the beginning of every list
    const have = answer && tab !== "all" ? answer.kinds[tab] : null;
    rows = have?.rows ?? []; cards = have?.cards ?? []; total = Infinity; next = 0; busy = false;
    if (rows.length || cards.length) paintKind(); else replace(body, wait());
    void moreOf();
  }
  async function moreOf(): Promise<void> {
    if (tab === "all" || busy || next >= total) return;
    const n = seq, k = tab;
    busy = true;
    try {
      const f = await searchKind(platform, q, k, next);
      if (n !== seq || k !== tab || scope.isDisposed) return;
      busy = false;
      const add = <T extends { uri: string }>(l: T[], m: T[]): T[] => { const s = new Set(l.map((x) => x.uri)); return [...l, ...m.filter((x) => !s.has(x.uri))]; };
      const before = rows.length + cards.length, seen = root.scrollTop;
      if (next === 0) { rows = []; cards = []; }
      rows = add(rows, f.rows).map((r, i) => ({ ...r, index: i })); cards = add(cards, f.cards);
      const grew = rows.length + cards.length > before || next === 0;
      next += SEARCH_PAGE;
      total = !f.rows.length && !f.cards.length || !grew ? 0 : k === "videos" ? Infinity : f.total; // Spotify gives no total for videos
      if (rows.length + cards.length !== before || next === SEARCH_PAGE) { paintKind(); root.scrollTop = seen; }
      status.textContent = t("find.count", { n: formatNumber(rows.length + cards.length, locale()) });
    } catch { if (n === seq && k === tab && !scope.isDisposed) { busy = false; total = 0; if (!rows.length && !cards.length) failed(startKind); } }
  }
  const wait = (): HTMLElement => h("div", { class: "ob-page-wait", "aria-busy": "true" }, ...Array.from({ length: 6 }, () => h("span", { class: "ob-sk ob-sk-row" })));

  async function ask(): Promise<void> {
    const n = ++seq;
    paintHead();
    body.classList.toggle("is-old", !!answer);
    if (!answer) replace(body, wait());
    try {
      const a = await searchAll(platform, q);
      if (n !== seq || scope.isDisposed) return;
      answer = a;
      body.classList.remove("is-old");
      paint();
      if (tab !== "all") startKind();
      ctx.ready();
      status.textContent = t("find.done", { q });
    } catch { if (n === seq && !scope.isDisposed) { answer = null; body.classList.remove("is-old"); failed(() => void ask()); } }
  }
  scope.on(root, "scroll", () => { if (tab !== "all" && root.scrollTop + root.clientHeight > root.scrollHeight - 900) void moreOf(); }, { passive: true });
  scope.add(store.events.on("change", ({ keys }) => { if (keys.some((k) => ["searchLayout", "searchSections", "listDensity"].includes(k)) && answer) paint(); }));
  for (const e of ["song", "playpause"] as const) scope.add(platform.events.on(e, () => list.paintStates()));
  scope.add(platform.events.on("library", () => void readLikes(shownRows(), true)));
  void history.getSignals().then((m) => { stats = m; }, () => undefined);
  void ask();
  return (target) => { q = target.uri.slice("spotify:search:".length); root.scrollTop = 0; void ask(); return true; };
}
