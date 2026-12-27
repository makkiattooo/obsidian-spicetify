/** Playlist, Liked Songs and album page. */
import { h, replace, setAttr, setText } from "../core/dom.ts";
import { formatDuration, formatNumber } from "../core/format.ts";
import { icon, setIcon } from "../icons/index.ts";
import { locale, t, tp } from "../i18n/index.ts";
import { Button, IconButton, Segmented, Switch, confirmDialog, menuLine, openPanel, openPopoverMenu, type MenuItem } from "../components/ui.ts";
import { entityMenuItems } from "../components/entityMenu.ts";
import { TRACK_COLUMNS, type Config, type ListKind, type ListLayout, type TrackColumn } from "../state/config.ts";
import { LIKED, loadCollection, type Collection } from "./source.ts";
import { DEFAULT_SORT, FLAGS, duplicateIndexes, NO_FILTER, filterRows, fold, isFiltered, sortRows, startsDesc, summarize, type Filter, type Flag, type Row, type Sort, type SortKey, type Stats } from "./model.ts";
import { TrackList, type ListOptions } from "./list.ts";
import { membership } from "../playlists/membership.ts";
import { openPeople, playlistMembers, roleOf, type Members } from "../playlists/editor.ts";
import { platformService } from "../platform/services.ts";
import { change, editDetails, openRowMenu, pickPlaylist, setSaved } from "./actions.ts";
import { expandable, pageLink } from "./cards.ts";
import { downloadButton } from "../downloads/view.ts";
import { createShufflePill } from "../playback/shuffleMenu.ts";
import type { NativeShuffleMode } from "../platform/spotify.ts";
import type { PageContext } from "./view.ts";

const P = (): any => (globalThis as any).Spicetify?.Platform;
const LAYOUT_ICON = { classic: "list", compact: "sort", detailed: "queue", gallery: "grid", analytics: "stats" } as const;
const LAYOUTS = Object.keys(LAYOUT_ICON) as ListLayout[];
const STATE_KEY = "obsidian:playlist-state";
const MAX_SAVED_STATES = 100;

interface SavedPlaylistState {
  sort?: Sort;
  flags?: Flag[];
  artists?: string[];
  layout?: ListLayout;
}

function readAllStates(): Record<string, SavedPlaylistState> {
  try {
    const raw = JSON.parse(localStorage.getItem(STATE_KEY) ?? "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch { return {}; }
}

function loadPlaylistState(uri: string): SavedPlaylistState {
  return readAllStates()[uri] ?? {};
}

function savePlaylistState(uri: string, next: SavedPlaylistState): void {
  try {
    const all = readAllStates();
    delete all[uri];
    const empty = !next.sort && !next.flags?.length && !next.artists?.length && !next.layout;
    if (!empty) all[uri] = next;
    const keys = Object.keys(all);
    while (keys.length > MAX_SAVED_STATES) delete all[keys.shift()!];
    localStorage.setItem(STATE_KEY, JSON.stringify(all));
  } catch { /* storage full */ }
}

/** Columns a page of this kind can fill; the others would only show dashes. */
const columnsOf = (k: ListKind): TrackColumn[] => TRACK_COLUMNS.filter((c) => (k === "album" ? !["album", "added", "addedBy", "year"].includes(c) : c !== "playcount" && !(k === "liked" && ["addedBy", "like"].includes(c))));

export function mountCollection(ctx: PageContext): void {
  const { platform, store, history, scope, root, uri, client } = ctx;
  const kind: ListKind = uri === LIKED ? "liked" : uri.startsWith("spotify:album:") ? "album" : "playlist";
  const saved = loadPlaylistState(uri);
  let data: Collection | null = null;
  let stats: Stats = new Map();
  let filter: Filter = {
    text: "",
    flags: Array.isArray(saved.flags) ? saved.flags.filter((f): f is Flag => (FLAGS as readonly string[]).includes(f)) : [],
    artists: Array.isArray(saved.artists) ? saved.artists.filter((a) => typeof a === "string") : [],
  };
  let sort: Sort = saved.sort && typeof saved.sort.key === "string" ? { key: saved.sort.key, desc: !!saved.sort.desc } : DEFAULT_SORT;
  let pageLayout: ListLayout | null = saved.layout && LAYOUTS.includes(saved.layout) ? saved.layout : null;
  let shown: Row[] = [];
  let searchOpen = false;
  const likes = new Map<string, boolean>();
  const liked = (u: string): boolean | null => (kind === "liked" ? true : /^spotify:(local|episode):/.test(u) ? null : likes.get(u) ?? null);
  const cfg = (): Config => store.get();
  const layout = (): ListLayout => pageLayout ?? cfg().listLayouts[kind];
  const activeFilterCount = (): number => filter.flags.length + filter.artists.length;

  function persistState(): void {
    savePlaylistState(uri, {
      sort: sort.key === DEFAULT_SORT.key && sort.desc === DEFAULT_SORT.desc ? undefined : sort,
      flags: filter.flags.length ? filter.flags : undefined,
      artists: filter.artists.length ? filter.artists : undefined,
      layout: pageLayout ?? undefined,
    });
  }

  /* ---- parts that live as long as the page ---- */
  const hero = h("header", { class: "ob-hero" });
  const bar = h("div", { class: "ob-page-bar" });
  const summary = h("div", { class: "ob-page-sum" });
  const empty = h("div", { class: "ob-page-empty", hidden: true });
  const selbar = h("div", { class: "ob-page-sel", hidden: true, role: "status" });
  const foot = h("div", { class: "ob-page-foot" });
  const list = new TrackList(root, options(), {
    stats: () => stats, liked,
    offline: (u) => client.trackOffline(u),
    membership: membership(platform),
    onLists: (rows, anchor) => pickPlaylist(anchor, ctx, rows.map((r) => r.uri)),
    onReorderColumns: (from, to) => {
      const order = cfg().listColumnOrder.filter((k) => k !== from);
      order.splice(order.indexOf(to) + (cfg().listColumnOrder.indexOf(from) < cfg().listColumnOrder.indexOf(to) ? 1 : 0), 0, from);
      store.update({ listColumnOrder: order });
    },
    sort: () => sort,
    playing: () => { const s = platform.snapshot(); return s.track ? { uri: s.track.uri, uid: here(s.contextUri) && data?.rows.some((r) => r.uid === s.track!.uid) ? s.track.uid : undefined, paused: s.isPaused } : null; },
    onSort: (key) => setSort(key === sort.key ? (sort.desc !== startsDesc(key) ? DEFAULT_SORT : { key, desc: !sort.desc }) : { key, desc: startsDesc(key) }),
    onPlay: (r) => { const s = platform.snapshot(); if (s.track?.uri === r.uri && here(s.contextUri)) platform.togglePlay(); else void play(r); },
    onLike: (r) => { const on = liked(r.uri) !== true; void setSaved(ctx, [r.uri], on).then(() => readLikes([r], true)); },
    onMenu: (rows, e) => openRowMenu(ctx, rows, e, { playlistUri: uri, liked, onRemove: canRemove() ? remove : undefined, onMove: canMove() ? (x, where) => void move(x, where) : undefined }),
    onLink: (u) => { const p = platform.uriToPath(u); if (p) platform.navigate(p); },
    onMove: (rows, before) => void move(rows, before),
    onRemove: (rows) => { if (canRemove()) remove(rows); },
    onVisible: (rows) => void readLikes(rows),
    onSelection: paintSelection,
  });
  scope.add(() => list.dispose());

  function options(): ListOptions {
    const c = cfg(), ok = new Set(columnsOf(kind));
    const columns = Object.fromEntries(TRACK_COLUMNS.map((k) => [k, ok.has(k) && c.listColumns[k]])) as ListOptions["columns"];
    if (layout() === "analytics") columns.plays = columns.lastPlayed = true;
    if (kind === "album") columns.cover = false;
    return { layout: layout(), columns, density: c.listDensity, album: kind === "album", reorder: canMove(), order: c.listColumnOrder };
  }
  const here = (context: string): boolean => !!context && (context === uri || (kind === "liked" && /:collection(:tracks)?$/.test(context)));
  const contextUri = (): string => platform.snapshot().contextUri;
  function canRemove(): boolean { return kind === "liked" || !!data?.canEditItems; }
  function canMove(): boolean { return !!data?.canEditItems && sort.key === "custom" && !sort.desc && !isFiltered(filter); }

  /* ---- actions ---- */
  async function play(from: Row | null, mode?: NativeShuffleMode): Promise<void> {
    if (mode !== undefined) await platform.setShuffleMode(mode, uri);
    const native = sort.key === "custom" && !sort.desc && !isFiltered(filter);
    const rows = native ? null : shown.filter((r) => r.playable);
    if (rows && !rows.length) return;
    const start = from ? { uri: from.uri, uid: from.uid, index: rows ? rows.indexOf(from) : from.index } : null;
    if (!(await platform.playList(uri, rows, start))) platform.notify(t("page.changeFailed"), true);
  }
  function remove(rows: Row[]): void {
    if (!rows.length) return;
    const run = () => change(ctx, () => (kind === "liked" ? P().LibraryAPI.remove({ uris: rows.map((r) => r.uri) }) : P().PlaylistAPI.remove(uri, rows.map((r) => ({ uri: r.uri, uid: r.uid ?? "" })))), t("page.removed", { n: rows.length })).then((ok) => { if (ok) list.clearSelection(); });
    if (rows.length === 1) void run();
    else void confirmDialog(t("page.remove"), t("page.removeAsk", { n: rows.length }), true).then((yes) => { if (yes) void run(); });
  }
  async function move(rows: Row[], to: Row | null | "start" | "end"): Promise<void> {
    if (!data || !rows.length || (to && typeof to === "object" && rows.includes(to))) return;
    const where = to === "start" ? { before: "start" } : to === "end" || to === null ? { after: "end" } : { before: { uri: to.uri, uid: to.uid ?? "" } };
    await change(ctx, () => P().PlaylistAPI.move(uri, rows.map((r) => ({ uri: r.uri, uid: r.uid ?? "" })), where), "");
  }
  async function readLikes(rows: Row[], again = false): Promise<void> {
    if (kind === "liked") return;
    const want = [...new Set(rows.map((r) => r.uri))].filter((u) => /^spotify:track:/.test(u) && (again || !likes.has(u)));
    if (!want.length) return;
    const got = await platform.savedStatus(want);
    if (!got || scope.isDisposed) return;
    want.forEach((u, i) => likes.set(u, got[i]));
    list.paintStates();
  }

  /* ---- state changes ---- */
  function setSort(s: Sort): void { sort = s; persistState(); apply(); paintBar(); }
  function setFilter(f: Partial<Filter>): void {
    filter = { ...filter, ...f };
    persistState();
    const needLikes = filter.flags.includes("liked") && kind !== "liked" && data && data.rows.some((r) => !likes.has(r.uri));
    if (needLikes) void readLikes(data!.rows).then(() => { if (!scope.isDisposed) apply(); });
    apply(); paintBar(); if (layout() === "analytics") paintSummary();
  }
  function setPageLayout(l: ListLayout): void {
    pageLayout = l;
    persistState();
    list.setOptions(options());
    list.setRows(shown);
    paintBar();
    paintSummary();
    list.invalidateOffset();
  }
  function apply(): void {
    if (!data) return;
    shown = sortRows(filterRows(data.rows, filter, stats, liked), sort, stats);
    list.setOptions(options());
    list.setRows(shown);
    empty.hidden = shown.length > 0;
    list.el.hidden = !shown.length;
    if (!shown.length) replace(empty, icon(isFiltered(filter) ? "filter" : "library", { size: 40 }), h("strong", null, t(isFiltered(filter) ? "page.noMatch" : "page.noTracks")), isFiltered(filter) ? Button(t("page.clearFilter"), () => { search.value = ""; setSearchOpen(false); setFilter({ ...NO_FILTER }); }) : null);
    setText(count, isFiltered(filter) ? t("page.shownOf", { n: shown.length, total: data.rows.length }) : "");
  }

  /* ---- toolbar (progressive disclosure) ---- */
  const playBtn = h("button", { type: "button", class: "ob-play-lg", onClick: () => { if (here(contextUri())) platform.togglePlay(); else void play(null); } }, icon("play", { size: 28, fill: true }));
  const shufflePill = createShufflePill({
    platform,
    scope,
    contextUri: () => uri,
    iconSize: 20,
    className: "ob-page-shuffle",
  });
  const syncShuffle = () => shufflePill.sync();

  const saveBtn = h("button", { type: "button", class: "ob-page-ic", onClick: () => {
    if (!data || data.saved === null) return;
    const on = !data.saved;
    void change(ctx, () => (kind === "playlist" ? (on ? P().RootlistAPI.add([uri], { before: "start" }) : P().RootlistAPI.remove([{ uri }])) : P().LibraryAPI[on ? "add" : "remove"]({ uris: [uri] })), t(on ? "page.saved" : "page.unsaved"));
  } }, icon("favorite", { size: 24 }));
  const dlBtn = downloadButton(ctx, uri, scope);

  // Collapsible search: icon button expands to input on click / Ctrl+F
  const search = h("input", { type: "search", class: "ob-input ob-page-find", placeholder: t("page.find"), "aria-label": t("page.find"), onInput: () => { setFilter({ text: search.value }); clearSearchBtn.hidden = !search.value; } });
  const clearSearchBtn = IconButton("close", t("page.clearFilter"), () => { search.value = ""; clearSearchBtn.hidden = true; setFilter({ text: "" }); setSearchOpen(false); }, { size: 16, className: "ob-find-clear" });
  clearSearchBtn.hidden = true;
  const searchTrigger = IconButton("search", t("page.find"), () => setSearchOpen(true, true), { size: 20, className: "ob-page-ic ob-find-btn" });
  const searchWrap = h("div", { class: "ob-find-wrap" }, searchTrigger, h("div", { class: "ob-find-box" }, icon("search", { size: 16 }), search, clearSearchBtn));
  function setSearchOpen(open: boolean, focus = false): void {
    searchOpen = open || !!search.value;
    searchWrap.classList.toggle("is-open", searchOpen);
    if (focus && searchOpen) { search.focus(); search.select(); }
  }
  search.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      if (search.value) { search.value = ""; clearSearchBtn.hidden = true; setFilter({ text: "" }); }
      setSearchOpen(false);
      searchTrigger.focus();
    } else if (e.key === "ArrowDown" && shown.length) { e.preventDefault(); list.reveal(0); }
  });
  search.addEventListener("blur", () => { if (!search.value) setSearchOpen(false); });
  const count = h("span", { class: "ob-page-count", role: "status" });

  function sortOptions(): [SortKey, string][] {
    const keys: SortKey[] = kind === "album" ? ["custom", "title", "duration", "playcount", "plays", "lastPlayed", "rediscover"] : ["custom", "added", "title", "artist", "album", "duration", "year", "plays", "lastPlayed", "rediscover"];
    return keys.map((k) => [k, t(k === "custom" ? (kind === "album" ? "sort.album" : kind === "liked" ? "sort.recent" : "sort.custom") : k === "album" ? "sort.album2" : `sort.${k}`)]);
  }
  function currentSortLabel(): string {
    return sortOptions().find(([k]) => k === sort.key)?.[1] ?? t("sort.custom");
  }

  function openSortMenu(anchor: HTMLElement): void {
    const items: MenuItem[] = [
      ...sortOptions().map(([k, label]): MenuItem => ({
        label,
        iconName: sort.key === k ? (sort.desc ? "expand" : "collapse") : undefined,
        active: sort.key === k,
        onSelect: () => setSort(k === sort.key ? { key: k, desc: !sort.desc } : k === "custom" ? DEFAULT_SORT : { key: k, desc: startsDesc(k) }),
      })),
      menuLine,
      { label: t(sort.desc ? "sort.asc" : "sort.desc"), iconName: sort.desc ? "collapse" : "expand", onSelect: () => setSort({ key: sort.key, desc: !sort.desc }) },
    ];
    openPopoverMenu(anchor, items, "right");
  }

  function filterPanel(anchor: HTMLElement): void {
    if (!data) return;
    const flags = FLAGS.filter((f) => (f === "liked" ? kind !== "liked" : f === "explicit" ? data!.rows.some((r) => r.explicit) : f === "video" ? data!.rows.some((r) => r.video) : f === "unavailable" ? data!.rows.some((r) => !r.playable) : f === "played" ? stats.size > 0 : f === "duplicates" ? duplicateIndexes(data!.rows).size > 0 : true));
    const allArtists = summarize(data.rows, stats).artists;
    const body = h("div", { class: "ob-view ob-filter-panel" });
    let artistQuery = "";

    const toggleFlag = (f: Flag) => {
      setFilter({ flags: filter.flags.includes(f) ? filter.flags.filter((x) => x !== f) : [...filter.flags.filter((x) => !(x === "played" && f === "unplayed") && !(x === "unplayed" && f === "played")), f] });
      draw();
    };
    const toggleArtist = (name: string) => {
      setFilter({ artists: filter.artists.includes(name) ? filter.artists.filter((x) => x !== name) : [...filter.artists, name] });
      draw();
    };

    const flagBox = h("div", { class: "ob-filter-chips" });
    const artistInput = h("input", { type: "search", class: "ob-input", placeholder: t("page.artistFind"), "aria-label": t("page.artistFind"), onInput: () => { artistQuery = fold(artistInput.value.trim()); drawArtists(); } });
    const artistBox = h("div", { class: "ob-pick-list ob-filter-artists" });
    const clearBtn = Button(t("page.clearFilter"), () => { search.value = ""; clearSearchBtn.hidden = true; setSearchOpen(false); setFilter({ ...NO_FILTER }); draw(); });

    const drawArtists = () => {
      replace(artistBox, ...allArtists.filter((a) => !artistQuery || fold(a.name).includes(artistQuery)).slice(0, 80).map((a) =>
        h("button", { type: "button", class: "ob-pick", "data-nav": true, "aria-pressed": String(filter.artists.includes(a.name)), onClick: () => toggleArtist(a.name) },
          icon(filter.artists.includes(a.name) ? "check" : "artist", { size: 20 }),
          h("span", null, a.name, h("small", null, tp("tracks", a.count))))));
    };
    const draw = () => {
      replace(flagBox, ...flags.map((f) => h("button", { type: "button", class: `ob-chip2${filter.flags.includes(f) ? " is-on" : ""}`, "aria-pressed": String(filter.flags.includes(f)), onClick: () => toggleFlag(f) }, t(`flag.${f}`))));
      drawArtists();
      clearBtn.hidden = !isFiltered(filter);
    };

    replace(body,
      h("header", { class: "ob-panel-head" }, h("h2", null, t("page.filters")), clearBtn),
      flags.length ? flagBox : null,
      allArtists.length > 1 ? h("h3", null, t("page.artistFilter")) : null,
      allArtists.length > 1 ? artistInput : null,
      allArtists.length > 1 ? artistBox : null,
    );
    draw();
    openPanel(anchor, body, { label: t("page.filters"), width: 340 });
  }

  function viewPanel(anchor: HTMLElement): void {
    const row = (label: string, ctl: HTMLElement) => h("div", { class: "ob-opt" }, h("span", null, label), ctl);
    const body = h("div", { class: "ob-view" });
    const draw = () => {
      const cur = layout();
      replace(body,
        h("header", { class: "ob-panel-head" }, h("h2", null, t("page.view"))),
        h("h3", null, t("layout.title")),
        h("div", { class: "ob-layout-grid", role: "radiogroup", "aria-label": t("layout.title") },
          ...LAYOUTS.map((k) => h("button", { type: "button", role: "radio", "aria-checked": String(cur === k), class: `ob-layout-opt${cur === k ? " is-on" : ""}`, onClick: () => { setPageLayout(k); draw(); } }, icon(LAYOUT_ICON[k], { size: 20 }), h("span", null, t(`layout.${k}`))))),
        h("h3", null, t("page.density")),
        Segmented(cfg().listDensity, [["dense", t("page.dense")], ["normal", t("page.normal")], ["roomy", t("page.roomy")]], (v) => store.update({ listDensity: v })),
        h("h3", null, t("page.columns")),
        ...cfg().listColumnOrder.filter((c) => columnsOf(kind).includes(c) && !(kind === "album" && c === "cover")).map((c, i, list) => {
          const move = (to: number) => { const order = cfg().listColumnOrder.filter((k) => k !== c), at = order.indexOf(list[to]); order.splice(to > i ? at + 1 : at, 0, c); store.update({ listColumnOrder: order }); draw(); };
          const fixed = c === "index" || c === "cover";
          return row(t(`col.${c}`), h("span", { class: "ob-inline" },
            fixed ? null : IconButton("up", `${t("set.np.moveUp")}: ${t(`col.${c}`)}`, () => move(i - 1), { size: 16, disabled: i === 0 || list[i - 1] === "index" || list[i - 1] === "cover" }),
            fixed ? null : IconButton("down", `${t("col.moveDown")}: ${t(`col.${c}`)}`, () => move(i + 1), { size: 16, disabled: i === list.length - 1 }),
            Switch(cfg().listColumns[c], t(`col.${c}`), (v) => store.update({ listColumns: { ...cfg().listColumns, [c]: v } }))));
        }),
        list.hasCustomWidths() ? Button(t("col.resetWidths"), () => { list.resetColumnWidths(); draw(); }, { iconName: "reset" }) : null,
        h("p", { class: "ob-hint" }, t("page.columnsHint")),
      );
    };
    draw();
    openPanel(anchor, body, { label: t("page.view"), width: 330 });
  }

  function paintBar(): void {
    const focused = document.activeElement === search;
    const fCount = activeFilterCount();
    const filterBtn = h("button", {
      type: "button",
      class: `ob-page-tool ob-page-filter${fCount ? " is-on" : ""}`,
      "aria-haspopup": "dialog",
      "aria-expanded": "false",
      "aria-label": fCount ? `${t("page.filters")} (${fCount})` : t("page.filters"),
      title: t("page.filters"),
    }, icon("filter", { size: 20 }), h("span", { class: "ob-tool-lbl" }, t("page.filters")), fCount ? h("span", { class: "ob-tool-badge" }, String(fCount)) : null);

    const sortBtn = h("button", {
      type: "button",
      class: `ob-page-tool ob-page-sort${sort.key !== DEFAULT_SORT.key || sort.desc !== DEFAULT_SORT.desc ? " is-on" : ""}`,
      "aria-haspopup": "menu",
      "aria-expanded": "false",
      "aria-label": `${t("sort.by")}: ${currentSortLabel()}`,
      title: `${t("sort.by")}: ${currentSortLabel()}`,
    }, icon("sort", { size: 20 }), h("span", { class: "ob-tool-lbl" }, currentSortLabel()), icon(sort.desc ? "expand" : "collapse", { size: 16 }));

    const viewBtn = h("button", {
      type: "button",
      class: "ob-page-tool ob-page-view",
      "aria-haspopup": "dialog",
      "aria-expanded": "false",
      "aria-label": `${t("page.view")}: ${t(`layout.${layout()}`)}`,
      title: `${t("page.view")}: ${t(`layout.${layout()}`)}`,
    }, icon(LAYOUT_ICON[layout()], { size: 20 }), h("span", { class: "ob-tool-lbl" }, t(`layout.${layout()}`)));

    replace(bar,
      playBtn,
      shufflePill.el,
      data && data.saved !== null && !data.own ? saveBtn : null,
      dlBtn,
      IconButton("more", t("dock_overflow"), () => {}, { size: 24, className: "ob-page-ic ob-page-more" }),
      h("span", { class: "ob-page-gap" }),
      count,
      searchWrap,
      filterBtn,
      sortBtn,
      viewBtn,
    );
    if (focused) search.focus();
    paintPlay(); paintSave();
  }
  bar.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button");
    if (b?.classList.contains("ob-page-more")) openPopoverMenu(b, moreItems());
    else if (b?.classList.contains("ob-page-filter")) filterPanel(b);
    else if (b?.classList.contains("ob-page-sort")) openSortMenu(b);
    else if (b?.classList.contains("ob-page-view")) viewPanel(b);
  });
  function moreItems(): MenuItem[] {
    if (!data) return [];
    const d = data;
    const items = entityMenuItems(ctx, uri, undefined, { name: d.name, subtitle: d.owner[0]?.name ?? "", image: d.image }).filter((i) => i.iconName !== "openNew");
    if (d.canEditMetadata && !items.some((i) => i.label === t("menu.manage"))) items.push({ label: t("page.edit"), iconName: "edit", onSelect: () => editDetails(ctx, uri, { name: d.name, description: d.description, image: d.image }, () => refresh()) });
    if (kind === "playlist" && d.own) items.push({ label: t("page.delete"), iconName: "delete", danger: true, onSelect: () => void confirmDialog(t("page.delete"), t("page.deleteAsk", { name: d.name }), true).then((yes) => { if (yes) void change(ctx, () => P().RootlistAPI.remove([{ uri }]), t("page.deleted")).then((ok) => { if (ok) platform.navigate("/"); }); }) } as MenuItem);
    items.push(menuLine, { label: t("page.native"), iconName: "swap", onSelect: () => store.update({ pageViews: { ...cfg().pageViews, [kind]: false } }) });
    return items;
  }
  function paintPlay(): void {
    const s = platform.snapshot(), on = here(s.contextUri) && !s.isPaused;
    setIcon(playBtn.firstElementChild as SVGSVGElement, on ? "pause" : "play", true);
    setAttr(playBtn, "aria-label", t(on ? "dock_pause" : "home.action.play"));
  }
  function paintSave(): void {
    const on = data?.saved === true;
    saveBtn.classList.toggle("is-on", on);
    setAttr(saveBtn, "aria-label", t(on ? "page.unsave" : "page.save"));
    setAttr(saveBtn, "title", t(on ? "page.unsave" : "page.save"));
    setIcon(saveBtn.firstElementChild as SVGSVGElement, on ? "check" : "add");
  }

  /* ---- who is on the playlist, the user's role, and what Spotify says about the taste profile ---- */
  const social = h("div", { class: "ob-hero-social" });
  let people: Members | null = null;
  async function loadSocial(): Promise<void> {
    if (kind !== "playlist" || !data) return;
    const taste = platformService("CollectionPlatformAPI");
    const [members, out] = await Promise.all([playlistMembers(uri).catch(() => null), Promise.resolve(taste?.contains?.("ignoreinrecs", [uri])).catch(() => null)]);
    people = members;
    const me = await client.me().catch(() => null);
    const mine = members?.list.find((m) => m.name === me?.name);
    const faces = members && members.list.length > 1 ? members.list.slice(0, 5) : [];
    replace(social,
      faces.length ? h("button", { type: "button", class: "ob-hero-people", "aria-haspopup": "dialog", title: t("people.title"), "aria-label": `${t("people.title")}: ${members!.list.map((m) => m.name).join(", ")}`, onClick: () => openPeople(platform, uri, () => refresh()) },
        ...faces.map((m) => (m.image ? h("img", { src: m.image, alt: "" }) : h("i", null, m.name.slice(0, 1))))) : null,
      h("span", null, data.own ? t("people.owner") : mine ? roleOf(mine) : data.canEditItems ? t("people.contributor") : t("people.listener")),
      Array.isArray(out) && out[0] ? h("span", { class: "ob-hero-flag" }, t("edit.tasteOut")) : null);
  }

  /* ---- header ---- */
  function paintHero(): void {
    const d = data!, loc = locale(), ms = d.rows.reduce((n, r) => n + r.durationMs, 0);
    const style = cfg()[kind === "album" ? "albumHeader" : "playlistHeader"];
    hero.className = `ob-hero is-${style}`;
    if (d.tint) hero.style.setProperty("--hero-tint", d.tint); else hero.style.removeProperty("--hero-tint");
    const type = kind === "album" ? t(`album.${["SINGLE", "EP", "COMPILATION"].includes(d.albumType) ? d.albumType.toLowerCase() : "album"}`) : t(d.isPrivate ? "page.privatePlaylist" : "page.playlist");
    const date = d.date ? (d.date.length === 4 ? d.date : new Intl.DateTimeFormat(loc, { dateStyle: "long", timeZone: "UTC" }).format(Date.parse(d.date))) : "";
    const facts = [date, tp("tracks", d.rows.length || d.total), ms ? formatDuration(ms, loc) : "", d.likes ? t("page.likes", { n: formatNumber(d.likes, loc) }) : ""].filter(Boolean);
    replace(hero,
      style === "cinematic" && d.image ? h("div", { class: "ob-hero-bg", style: `background-image:url("${d.image}")`, "aria-hidden": "true" }) : null,
      h("div", { class: `ob-hero-art${kind === "liked" ? " is-liked" : ""}`, "aria-hidden": "true" }, d.image ? h("img", { src: d.image, alt: "", decoding: "async" }) : icon(kind === "liked" ? "favorite" : "playlist", { size: 40, fill: kind === "liked" })),
      h("div", { class: "ob-hero-txt" },
        h("span", { class: "ob-hero-kind" }, type),
        h("h1", { class: d.name.length > 38 ? "is-long" : d.name.length > 20 ? "is-mid" : "", title: d.name }, d.name),
        d.description ? h("p", { class: "ob-hero-desc" }, d.description) : null,
        kind === "playlist" ? social : null,
        h("div", { class: "ob-hero-facts" }, ...d.owner.slice(0, 4).map((o) => pageLink(ctx, o.uri, "ob-hero-by", o.image ? h("img", { src: o.image, alt: "" }) : null, o.name)), ...facts.map((f) => h("span", null, f))),
      ));
  }

  /* ---- analytics layout ---- */
  function paintSummary(): void {
    summary.hidden = layout() !== "analytics";
    if (summary.hidden || !data) return;
    const s = summarize(data.rows, stats), loc = locale();
    const kpi = (v: string, label: string, flag?: Flag) => h(flag ? "button" : "div", { class: `ob-sum-kpi${flag && filter.flags.includes(flag) ? " is-on" : ""}`, type: flag ? "button" : null, onClick: flag ? () => setFilter({ flags: filter.flags.includes(flag) ? [] : [flag] }) : null }, h("strong", null, v), h("span", null, label));
    const bars = (rows: { label: string; n: number; on?: boolean; pick?: () => void }[]) => { const max = Math.max(1, ...rows.map((r) => r.n)); return h("div", { class: "ob-sum-bars" }, ...rows.map((r) => h(r.pick ? "button" : "div", { class: `ob-sum-bar${r.on ? " is-on" : ""}`, type: r.pick ? "button" : null, onClick: r.pick ?? null }, h("span", { title: r.label }, r.label), h("i", { style: `--v:${r.n / max}` }), h("b", null, String(r.n))))); };
    replace(summary,
      h("div", { class: "ob-sum-kpis" },
        kpi(`${s.tracks ? Math.round((s.heard / new Set(data.rows.map((r) => r.uri)).size) * 100) : 0}%`, t("sum.heard"), "played"), kpi(formatNumber(s.plays, loc), t("sum.plays")), kpi(formatDuration(s.listenedMs, loc), t("sum.time")),
        kpi(String(s.artists.length), t("sum.artists")), kpi(String(s.duplicates), t("sum.duplicates"), "duplicates"), s.unavailable ? kpi(String(s.unavailable), t("sum.unavailable"), "unavailable") : null),
      h("div", { class: "ob-sum-two" },
        h("div", null, h("h3", null, t("sum.topArtists")), bars(s.artists.slice(0, 6).map((a) => ({ label: a.name, n: a.count, on: filter.artists.includes(a.name), pick: () => setFilter({ artists: filter.artists.includes(a.name) ? [] : [a.name] }) })))),
        s.decades.length > 1 ? h("div", null, h("h3", null, t("sum.decades")), bars(s.decades.slice(-6).map((x) => ({ label: `${x.from}–${x.from + 9}`, n: x.count })))) : null),
      h("p", { class: "ob-hint" }, t("sum.source")));
  }

  /* ---- bulk selection bar ---- */
  function paintSelection(rows: Row[]): void {
    selbar.hidden = rows.length < 2;
    if (selbar.hidden) return;
    const uris = rows.map((r) => r.uri);
    const allLiked = rows.every((r) => liked(r.uri) === true);
    const canSave = rows.some((r) => liked(r.uri) !== null);
    const addBtn = IconButton("add", t("page.addToPlaylist"), () => pickPlaylist(addBtn, ctx, uris), { size: 20, className: "ob-page-ic" });
    const moreBtn = IconButton("more", t("dock_overflow"), () => {}, { size: 20, className: "ob-page-ic" });
    moreBtn.addEventListener("click", (e) => openRowMenu(ctx, rows, e, { playlistUri: uri, liked, onRemove: canRemove() ? remove : undefined, onMove: canMove() ? (x, w) => void move(x, w) : undefined }));
    replace(selbar,
      h("strong", null, tp("tracks", rows.length)),
      h("span", null, formatDuration(rows.reduce((n, r) => n + r.durationMs, 0), locale())),
      Button(t("home.action.play"), () => void platform.playList(uri, rows, null), { iconName: "play" }),
      platform.capabilities().queueAdd ? IconButton("queue", t("menu.queue"), () => void platform.addToQueue(uris).then((ok) => platform.notify(ok ? t("center_drop_added", { n: uris.length }) : t("center_drop_failed"), !ok)), { size: 20, className: "ob-page-ic" }) : null,
      addBtn,
      canSave ? IconButton("favorite", t(allLiked ? "dock_favorite_remove" : "dock_favorite_add"), () => void setSaved(ctx, uris, !allLiked).then(() => readLikes(rows, true)), { size: 20, className: "ob-page-ic" }) : null,
      canRemove() ? IconButton("remove", t("page.remove"), () => remove(rows), { size: 20, className: "ob-page-ic" }) : null,
      moreBtn,
      IconButton("close", t("page.clearSelection"), () => list.clearSelection(), { size: 20, className: "ob-page-ic" }));
  }

  /* ---- below the list ---- */
  async function paintFoot(): Promise<void> {
    const d = data!;
    if (kind === "album") {
      replace(foot, expandable(ctx, "more", t("page.moreBy", { name: d.owner[0]?.name ?? "" }), d.more),
        h("div", { class: "ob-page-legal" }, d.label ? h("p", null, `${t("page.label")}: ${d.label}`) : null, ...d.copyright.map((c) => h("p", null, c))));
    } else if (kind === "playlist" && d.canEditItems && d.rows.length) {
      type Rec = { uri: string; name: string; artist: string; image: string };
      const load = async (): Promise<Rec[]> => ((await P().PlaylistAPI.getRecommendedTracks(uri, d.rows.slice(-100).map((r) => r.id).filter(Boolean), 10)) ?? []).map((x: any) => ({ uri: String(x.uri ?? x.originalId), name: String(x.name ?? ""), artist: (x.artists ?? []).map((a: any) => a.name).join(", "), image: String(x.album?.imageUrl ?? "") }));
      const box = h("div", { class: "ob-recs" });
      const fill = async () => {
        try {
          const have = new Set(d.rows.map((r) => r.uri)), recs = (await load()).filter((r) => r.uri && !have.has(r.uri));
          if (scope.isDisposed) return;
          foot.hidden = !recs.length;
          replace(box, ...recs.map((r) => { const el = h("div", { class: "ob-rec" }, h("button", { type: "button", class: "ob-tl-art", "aria-label": `${t("home.action.play")}: ${r.name}`, onClick: () => platform.play(r.uri) }, r.image ? h("img", { src: r.image, alt: "", loading: "lazy" }) : icon("album", { size: 20 })), h("div", null, h("strong", null, r.name), h("span", null, r.artist)), Button(t("page.add"), () => void change(ctx, () => P().PlaylistAPI.add(uri, [r.uri], { after: "end" }), t("page.addedTo", { n: 1, name: d.name })).then((ok) => { if (ok) el.remove(); }))); return el; }));
        } catch { foot.hidden = true; }
      };
      replace(foot, h("section", { class: "ob-psec" }, h("header", { class: "ob-psec-head" }, h("h2", null, t("page.recommended")), h("button", { type: "button", class: "ob-plink", onClick: () => void fill() }, t("page.other"))), box));
      await fill();
    }
  }

  /* ---- data ---- */
  const KEY = `library:page:${uri}`;
  const read = () => platform.remote.get(KEY, 5 * 60_000, () => loadCollection(kind, uri, platform, t("page.liked")));
  let seq = 0;
  async function refresh(): Promise<void> {
    const n = ++seq;
    let next: Collection | null;
    try { next = await read(); } catch (e) { if (!data) ctx.giveUp(e); return; }
    if (scope.isDisposed || n !== seq || next === data) return;
    if (!next) { ctx.giveUp("no data"); return; }
    const first = !data;
    data = next;
    if (first) replace(root, hero, bar, summary, selbar, list.el, empty, foot);
    paintHero(); apply(); paintBar(); paintSummary(); void loadSocial();
    if (first) { ctx.ready(); list.invalidateOffset(); void paintFoot(); }
  }
  void refresh();
  syncShuffle();
  const readStats = () => history.getSignals().then((m) => {
    if (scope.isDisposed) return;
    stats = m;
    if (!data) return;
    paintSummary();
    if (layout() === "analytics" || cfg().listColumns.plays || cfg().listColumns.lastPlayed || ["plays", "lastPlayed", "rediscover"].includes(sort.key) || filter.flags.length) apply();
  }, () => undefined);
  void readStats();

  scope.add(platform.events.on("library", () => { if (kind !== "liked" && likes.size) void readLikes(list.visible.filter((r) => likes.has(r.uri)), true); void refresh(); }));
  scope.add(history.events.on("recorded", () => void readStats()));
  const playState = () => { paintPlay(); list.paintStates(); syncShuffle(); };
  scope.add(platform.events.on("song", playState));
  scope.add(platform.events.on("playpause", playState));
  scope.add(platform.events.on("state", syncShuffle));
  scope.add(platform.events.on("shuffle", (ev) => { if (!ev || ev.contextUri === uri) syncShuffle(); }));
  scope.add(client.events.on("downloads", () => list.paintStates()));
  scope.add(store.events.on("change", ({ keys }) => {
    if (!data) return;
    if (keys.some((k) => ["listLayouts", "listColumns", "listColumnOrder", "listDensity"].includes(k))) { list.setOptions(options()); list.setRows(shown); paintBar(); paintSummary(); list.invalidateOffset(); }
    if (keys.includes("albumHeader") || keys.includes("playlistHeader")) { paintHero(); list.invalidateOffset(); }
  }));
  scope.resize(hero, () => list.invalidateOffset());
  scope.resize(summary, () => list.invalidateOffset());
  scope.on(document, "keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f" && data && !document.querySelector('[aria-modal="true"]')) { e.preventDefault(); e.stopPropagation(); setSearchOpen(true, true); }
  }, true);
}
