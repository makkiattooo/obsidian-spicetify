/** Playlist, Liked Songs and album page. */
import { h, replace, setAttr, setText } from "../core/dom.ts";
import { formatDuration, formatNumber } from "../core/format.ts";
import { icon, setIcon } from "../icons/index.ts";
import { locale, t, tp } from "../i18n/index.ts";
import { Button, IconButton, Segmented, Select, Switch, confirmDialog, openPanel, openPopoverMenu, type MenuItem } from "../components/ui.ts";
import { entityMenuItems } from "../components/entityMenu.ts";
import { TRACK_COLUMNS, type Config, type ListKind, type ListLayout, type TrackColumn } from "../state/config.ts";
import { LIKED, loadCollection, type Collection } from "./source.ts";
import { DEFAULT_SORT, FLAGS, duplicateIndexes, NO_FILTER, filterRows, fold, isFiltered, sortRows, startsDesc, summarize, type Filter, type Flag, type Row, type Sort, type SortKey, type Stats } from "./model.ts";
import { TrackList, type ListOptions } from "./list.ts";
import { change, editDetails, openRowMenu, setSaved } from "./actions.ts";
import { expandable, pageLink } from "./cards.ts";
import { downloadButton } from "../downloads/view.ts";
import type { PageContext } from "./view.ts";

/** How each page was last sorted, until Spotify is closed. */
const lastSort = new Map<string, Sort>();
const P = (): any => (globalThis as any).Spicetify?.Platform;
const LAYOUT_ICON = { classic: "list", compact: "sort", detailed: "queue", gallery: "grid", analytics: "stats" } as const;
/** Columns a page of this kind can fill; the others would only show dashes. */
const columnsOf = (k: ListKind): TrackColumn[] => TRACK_COLUMNS.filter((c) => (k === "album" ? !["album", "added", "addedBy", "year"].includes(c) : c !== "playcount" && !(k === "liked" && ["addedBy", "like"].includes(c))));

export function mountCollection(ctx: PageContext): void {
  const { platform, store, history, scope, root, uri } = ctx;
  const kind: ListKind = uri === LIKED ? "liked" : uri.startsWith("spotify:album:") ? "album" : "playlist";
  let data: Collection | null = null;
  let stats: Stats = new Map();
  let filter: Filter = { ...NO_FILTER };
  let sort: Sort = lastSort.get(uri) ?? DEFAULT_SORT;
  let shown: Row[] = [];
  const likes = new Map<string, boolean>();
  const liked = (u: string): boolean | null => (kind === "liked" ? true : /^spotify:(local|episode):/.test(u) ? null : likes.get(u) ?? null);
  const cfg = (): Config => store.get();
  const layout = (): ListLayout => cfg().listLayouts[kind];

  /* ---- parts that live as long as the page ---- */
  const hero = h("header", { class: "ob-hero" });
  const bar = h("div", { class: "ob-page-bar" });
  const chips = h("div", { class: "ob-page-chips" });
  const summary = h("div", { class: "ob-page-sum" });
  const empty = h("div", { class: "ob-page-empty", hidden: true });
  const selbar = h("div", { class: "ob-page-sel", hidden: true, role: "status" });
  const foot = h("div", { class: "ob-page-foot" });
  const list = new TrackList(root, options(), {
    stats: () => stats, liked, sort: () => sort,
    playing: () => { const s = platform.snapshot(); return s.track ? { uri: s.track.uri, uid: here(s.contextUri) && data?.rows.some((r) => r.uid === s.track!.uid) ? s.track.uid : undefined, paused: s.isPaused } : null; },
    onSort: (key) => setSort(key === sort.key ? (sort.desc !== startsDesc(key) ? DEFAULT_SORT : { key, desc: !sort.desc }) : { key, desc: startsDesc(key) }),
    onPlay: (r) => { const s = platform.snapshot(); if (s.track?.uri === r.uri && here(s.contextUri)) platform.togglePlay(); else void play(r); },
    onLike: (r) => { const on = liked(r.uri) !== true; void setSaved(ctx, [r.uri], on).then(() => readLikes([r], true)); },
    onMenu: (rows, e) => openRowMenu(ctx, rows, e, { liked, onRemove: canRemove() ? remove : undefined, onMove: canMove() ? (x, where) => void move(x, where) : undefined }),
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
    return { layout: layout(), columns, density: c.listDensity, album: kind === "album", reorder: canMove() };
  }
  const here = (context: string): boolean => !!context && (context === uri || (kind === "liked" && /:collection(:tracks)?$/.test(context)));
  const contextUri = (): string => platform.snapshot().contextUri;
  function canRemove(): boolean { return kind === "liked" || !!data?.canEditItems; }
  function canMove(): boolean { return !!data?.canEditItems && sort.key === "custom" && !sort.desc && !isFiltered(filter); }

  /* ---- actions ---- */
  async function play(from: Row | null, shuffle?: boolean): Promise<void> {
    if (shuffle !== undefined) platform.setShuffle(shuffle);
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
  function setSort(s: Sort): void { sort = s; if (s === DEFAULT_SORT) lastSort.delete(uri); else lastSort.set(uri, s); apply(); paintBar(); }
  function setFilter(f: Partial<Filter>): void {
    filter = { ...filter, ...f };
    const needLikes = filter.flags.includes("liked") && kind !== "liked" && data && data.rows.some((r) => !likes.has(r.uri));
    if (needLikes) void readLikes(data!.rows).then(() => { if (!scope.isDisposed) apply(); });
    apply(); paintChips(); if (layout() === "analytics") paintSummary();
  }
  function apply(): void {
    if (!data) return;
    shown = sortRows(filterRows(data.rows, filter, stats, liked), sort, stats);
    list.setOptions(options());
    list.setRows(shown);
    empty.hidden = shown.length > 0;
    list.el.hidden = !shown.length;
    if (!shown.length) replace(empty, icon(isFiltered(filter) ? "filter" : "library", { size: 40 }), h("strong", null, t(isFiltered(filter) ? "page.noMatch" : "page.noTracks")), isFiltered(filter) ? Button(t("page.clearFilter"), () => { search.value = ""; setFilter({ ...NO_FILTER }); }) : null);
    setText(count, isFiltered(filter) ? t("page.shownOf", { n: shown.length, total: data.rows.length }) : "");
  }

  /* ---- toolbar ---- */
  const playBtn = h("button", { type: "button", class: "ob-play-lg", onClick: () => { if (here(contextUri())) platform.togglePlay(); else void play(null); } }, icon("play", { size: 28, fill: true }));
  const saveBtn = h("button", { type: "button", class: "ob-page-ic", onClick: () => {
    if (!data || data.saved === null) return;
    const on = !data.saved;
    void change(ctx, () => (kind === "playlist" ? (on ? P().RootlistAPI.add([uri], { before: "start" }) : P().RootlistAPI.remove([{ uri }])) : P().LibraryAPI[on ? "add" : "remove"]({ uris: [uri] })), t(on ? "page.saved" : "page.unsaved"));
  } }, icon("favorite", { size: 24 }));
  const dlBtn = downloadButton(ctx, uri, scope);
  const search = h("input", { type: "search", class: "ob-input ob-page-find", placeholder: t("page.find"), "aria-label": t("page.find"), onInput: () => setFilter({ text: search.value }) });
  search.addEventListener("keydown", (e) => { if (e.key === "Escape" && search.value) { e.stopPropagation(); search.value = ""; setFilter({ text: "" }); } else if (e.key === "ArrowDown" && shown.length) { e.preventDefault(); list.reveal(0); } });
  const count = h("span", { class: "ob-page-count", role: "status" });

  function sortOptions(): [SortKey, string][] {
    const keys: SortKey[] = kind === "album" ? ["custom", "title", "duration", "playcount", "plays", "lastPlayed", "rediscover"] : ["custom", "added", "title", "artist", "album", "duration", "year", "plays", "lastPlayed", "rediscover"];
    return keys.map((k) => [k, t(k === "custom" ? (kind === "album" ? "sort.album" : kind === "liked" ? "sort.recent" : "sort.custom") : k === "album" ? "sort.album2" : `sort.${k}`)]);
  }
  function paintBar(): void {
    const L = (Object.keys(LAYOUT_ICON) as ListLayout[]).map((k) => h("button", { type: "button", role: "radio", "aria-checked": String(layout() === k), class: layout() === k ? "is-on" : "", title: t(`layout.${k}`), "aria-label": t(`layout.${k}`), onClick: () => store.update({ listLayouts: { ...cfg().listLayouts, [kind]: k } }) }, icon(LAYOUT_ICON[k], { size: 20 })));
    const focused = document.activeElement === search;
    replace(bar,
      playBtn,
      IconButton("shuffle", t("page.shufflePlay"), () => void play(null, true), { size: 24, className: "ob-page-ic" }),
      data && data.saved !== null && !data.own ? saveBtn : null, dlBtn,
      IconButton("more", t("dock_overflow"), () => {}, { size: 24, className: "ob-page-ic ob-page-more" }),
      h("span", { class: "ob-page-gap" }), count, search,
      Select(sort.key, sortOptions(), t("sort.by"), (k) => setSort(k === "custom" ? DEFAULT_SORT : { key: k, desc: startsDesc(k) })),
      h("button", { type: "button", class: "ob-page-ic", "aria-label": t(sort.desc ? "sort.desc" : "sort.asc"), title: t(sort.desc ? "sort.desc" : "sort.asc"), onClick: () => setSort({ key: sort.key, desc: !sort.desc }) }, icon(sort.desc ? "expand" : "collapse", { size: 20 })),
      h("div", { class: "ob-seg-ic", role: "radiogroup", "aria-label": t("layout.title") }, ...L),
      IconButton("filter", t("page.view"), () => {}, { size: 20, className: "ob-page-ic ob-page-view" }));
    if (focused) search.focus();
    paintPlay(); paintSave();
  }
  bar.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button");
    if (b?.classList.contains("ob-page-more")) openPopoverMenu(b, moreItems());
    else if (b?.classList.contains("ob-page-view")) viewPanel(b);
  });
  function moreItems(): MenuItem[] {
    if (!data) return [];
    const d = data;
    const items = entityMenuItems(ctx, uri, undefined, { name: d.name, subtitle: d.owner[0]?.name ?? "", image: d.image }).filter((i) => i.iconName !== "openNew");
    if (d.canEditMetadata) items.push({ label: t("page.edit"), iconName: "edit", onSelect: () => editDetails(ctx, uri, d, () => refresh()) });
    if (kind === "playlist" && d.own) items.push({ label: t("page.delete"), iconName: "delete", danger: true, onSelect: () => void confirmDialog(t("page.delete"), t("page.deleteAsk", { name: d.name }), true).then((yes) => { if (yes) void change(ctx, () => P().RootlistAPI.remove([{ uri }]), t("page.deleted")).then((ok) => { if (ok) platform.navigate("/"); }); }) } as MenuItem);
    items.push({ label: t("page.native"), iconName: "swap", onSelect: () => store.update({ pageViews: { ...cfg().pageViews, [kind]: false } }) });
    return items;
  }
  function viewPanel(anchor: HTMLElement): void {
    const row = (label: string, ctl: HTMLElement) => h("div", { class: "ob-opt" }, h("span", null, label), ctl);
    openPanel(anchor, h("div", { class: "ob-view" },
      h("header", { class: "ob-panel-head" }, h("h2", null, t("page.view"))),
      h("h3", null, t("page.density")),
      Segmented(cfg().listDensity, [["dense", t("page.dense")], ["normal", t("page.normal")], ["roomy", t("page.roomy")]], (v) => store.update({ listDensity: v })),
      h("h3", null, t("page.columns")),
      ...columnsOf(kind).filter((c) => !(kind === "album" && c === "cover")).map((c) => row(t(`col.${c}`), Switch(cfg().listColumns[c], t(`col.${c}`), (v) => store.update({ listColumns: { ...cfg().listColumns, [c]: v } })))),
      h("p", { class: "ob-hint" }, t("page.columnsHint")),
    ), { label: t("page.view"), width: 320 });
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

  /* ---- filters ---- */
  function paintChips(): void {
    if (!data) return;
    const flags = FLAGS.filter((f) => (f === "liked" ? kind !== "liked" : f === "explicit" ? data!.rows.some((r) => r.explicit) : f === "video" ? data!.rows.some((r) => r.video) : f === "unavailable" ? data!.rows.some((r) => !r.playable) : f === "played" ? stats.size > 0 : f === "duplicates" ? duplicateIndexes(data!.rows).size > 0 : true));
    const toggle = (f: Flag) => setFilter({ flags: filter.flags.includes(f) ? filter.flags.filter((x) => x !== f) : [...filter.flags.filter((x) => !(x === "played" && f === "unplayed") && !(x === "unplayed" && f === "played")), f] });
    const many = new Set(data.rows.flatMap((r) => r.artists.map((a) => a.name))).size > 1;
    replace(chips,
      !many ? null : h("button", { type: "button", class: `ob-chip2${filter.artists.length ? " is-on" : ""}`, onClick: (e: MouseEvent) => artistPanel(e.currentTarget as HTMLElement) }, icon("artist", { size: 16 }), filter.artists.length ? filter.artists.slice(0, 2).join(", ") + (filter.artists.length > 2 ? ` +${filter.artists.length - 2}` : "") : t("page.artistFilter")),
      ...flags.map((f) => h("button", { type: "button", class: `ob-chip2${filter.flags.includes(f) ? " is-on" : ""}`, "aria-pressed": String(filter.flags.includes(f)), onClick: () => toggle(f) }, t(`flag.${f}`))),
      isFiltered(filter) ? h("button", { type: "button", class: "ob-plink", onClick: () => { search.value = ""; setFilter({ ...NO_FILTER }); } }, t("page.clearFilter")) : null);
  }
  function artistPanel(anchor: HTMLElement): void {
    const all = summarize(data!.rows, stats).artists;
    const box = h("div", { class: "ob-pick-list" });
    const input = h("input", { type: "search", class: "ob-input", placeholder: t("page.artistFind"), "aria-label": t("page.artistFind"), onInput: () => paint() });
    const paint = () => { const f = fold(input.value.trim()); replace(box, ...all.filter((a) => !f || fold(a.name).includes(f)).slice(0, 120).map((a) => h("button", { type: "button", class: "ob-pick", "data-nav": true, "aria-pressed": String(filter.artists.includes(a.name)), onClick: () => { setFilter({ artists: filter.artists.includes(a.name) ? filter.artists.filter((x) => x !== a.name) : [...filter.artists, a.name] }); paint(); } }, icon(filter.artists.includes(a.name) ? "check" : "artist", { size: 20 }), h("span", null, a.name, h("small", null, tp("tracks", a.count)))))); };
    paint();
    openPanel(anchor, h("div", { class: "ob-pick-wrap" }, input, box), { label: t("page.artistFilter"), width: 320 });
    input.focus();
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
      h("div", { class: "ob-hero-art" }, d.image ? h("img", { src: d.image, alt: "", decoding: "async" }) : icon(kind === "liked" ? "favorite" : "playlist", { size: 40, fill: kind === "liked" })),
      h("div", { class: "ob-hero-txt" },
        h("span", { class: "ob-hero-kind" }, type),
        h("h1", { class: d.name.length > 38 ? "is-long" : d.name.length > 20 ? "is-mid" : "", title: d.name }, d.name),
        d.description ? h("p", { class: "ob-hero-desc" }, d.description) : null,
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

  /* ---- selection ---- */
  function paintSelection(rows: Row[]): void {
    selbar.hidden = rows.length < 2;
    if (selbar.hidden) return;
    replace(selbar, h("strong", null, tp("tracks", rows.length)), h("span", null, formatDuration(rows.reduce((n, r) => n + r.durationMs, 0), locale())),
      Button(t("home.action.play"), () => void platform.playList(uri, rows, null), { iconName: "play" }),
      IconButton("more", t("dock_overflow"), () => {}, { size: 20, className: "ob-page-ic" }),
      IconButton("close", t("page.clearSelection"), () => list.clearSelection(), { size: 20, className: "ob-page-ic" }));
    selbar.querySelectorAll<HTMLElement>(".ob-page-ic")[0].addEventListener("click", (e) => openRowMenu(ctx, rows, e, { liked, onRemove: canRemove() ? remove : undefined, onMove: canMove() ? (x, w) => void move(x, w) : undefined }));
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
    if (first) replace(root, hero, bar, chips, summary, selbar, list.el, empty, foot);
    paintHero(); apply(); paintBar(); paintChips(); paintSummary();
    if (first) { ctx.ready(); void paintFoot(); }
  }
  void refresh();
  const readStats = () => history.getSignals().then((m) => {
    if (scope.isDisposed) return;
    stats = m;
    if (!data) return;
    paintChips(); paintSummary();
    if (layout() === "analytics" || cfg().listColumns.plays || cfg().listColumns.lastPlayed || ["plays", "lastPlayed", "rediscover"].includes(sort.key) || filter.flags.length) apply();
  }, () => undefined);
  void readStats();

  scope.add(platform.events.on("library", () => { if (kind !== "liked" && likes.size) void readLikes(list.visible.filter((r) => likes.has(r.uri)), true); void refresh(); }));
  scope.add(history.events.on("recorded", () => void readStats()));
  const playState = () => { paintPlay(); list.paintStates(); };
  scope.add(platform.events.on("song", playState));
  scope.add(platform.events.on("playpause", playState));
  scope.add(store.events.on("change", ({ keys }) => {
    if (!data) return;
    if (keys.some((k) => ["listLayouts", "listColumns", "listDensity"].includes(k))) { list.setOptions(options()); list.setRows(shown); paintBar(); paintSummary(); list.invalidateOffset(); }
    if (keys.includes("albumHeader") || keys.includes("playlistHeader")) { paintHero(); list.invalidateOffset(); }
  }));
  scope.resize(hero, () => list.invalidateOffset());
  scope.resize(summary, () => list.invalidateOffset());
  scope.on(document, "keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f" && data && !document.querySelector('[aria-modal="true"]')) { e.preventDefault(); e.stopPropagation(); search.focus(); search.select(); }
  }, true);
}
