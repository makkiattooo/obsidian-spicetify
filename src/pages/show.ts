/** Podcast page: episodes with their progress, search, order and Spotify's own actions. */
import { h, replace, sanitizeText } from "../core/dom.ts";
import { formatDuration } from "../core/format.ts";
import { icon } from "../icons/index.ts";
import { locale, t } from "../i18n/index.ts";
import { Button, IconButton, Segmented, openContextMenu, openPopoverMenu } from "../components/ui.ts";
import { entityMenuItems } from "../components/entityMenu.ts";
import { downloadButton } from "../downloads/view.ts";
import { change } from "./actions.ts";
import { fold } from "./model.ts";
import { pickSource } from "./source.ts";
import type { PageContext } from "./view.ts";

interface Episode { uri: string; name: string; desc: string; image: string; date: string; ms: number; done: number; state: string; video: boolean; playable: boolean }
const P = (): any => (globalThis as any).Spicetify?.Platform;
const img = (l: any): string => pickSource((l ?? []).map((x: any) => ({ ...x, url: String(x?.url ?? "").replace(/^spotify:image:/, "https://i.scdn.co/image/") })), 320);
const toEpisode = (x: any): Episode => ({ uri: String(x.uri), name: sanitizeText(x.name, 300), desc: sanitizeText(x.description, 600), image: img(x.coverArt), date: String(x.releaseDate?.isoString ?? ""), ms: Number(x.duration?.milliseconds) || 0, done: Number(x.playedState?.playPositionMilliseconds) || 0, state: String(x.playedState?.state ?? ""), video: (x.mediaTypes ?? []).includes("VIDEO"), playable: x.playability?.playable !== false });

export function mountShow(ctx: PageContext): void {
  const { platform, root, scope, uri, client } = ctx, loc = locale(), PAGE = 50;
  let eps: Episode[] = [], total = 0, next = 0, busy = false, q = "", order: "new" | "old" = "new", only: "all" | "open" = "all";
  const list = h("div", { class: "ob-eps", role: "list" }), end = h("div", { class: "ob-eps-end" }), bar = h("div", { class: "ob-page-bar" });
  const more = async () => {
    if (busy || (total && next >= total)) return;
    busy = true;
    try { const r = await P().ShowAPI.getContents(uri, { offset: next, limit: PAGE }); total = Number(r?.totalCount) || 0; next += (r?.items ?? []).length || PAGE; const have = new Set(eps.map((e) => e.uri)); eps.push(...(r?.items ?? []).filter((x: any) => x?.uri && !have.has(x.uri)).map(toEpisode)); }
    finally { busy = false; }
    if (!scope.isDisposed) paint();
  };
  const all = async () => { while (!scope.isDisposed && next < total) await more(); };
  const row = (e: Episode) => {
    const s = platform.snapshot(), now = s.track?.uri === e.uri, done = e.state === "COMPLETED", left = e.ms - e.done;
    return h("article", { class: `ob-ep${now ? " is-now" : ""}${done ? " is-done" : ""}`, role: "listitem", "data-uri": e.uri, onContextmenu: ((ev: MouseEvent) => { ev.preventDefault(); ev.stopPropagation(); openContextMenu(ev, [...entityMenuItems(ctx, e.uri, undefined, { name: e.name, subtitle: "", image: e.image }), { label: t(done ? "show.unplayed" : "show.played"), iconName: "check", onSelect: () => void change(ctx, () => P().LibraryAPI[done ? "markAsUnPlayed" : "markAsPlayed"]([e.uri]), "").then((ok) => { if (ok) { e.state = done ? "NOT_STARTED" : "COMPLETED"; e.done = 0; paint(); } }) }]); }) as unknown as EventListener },
      e.image ? h("img", { src: e.image, alt: "", loading: "lazy", decoding: "async" }) : icon("audio", { size: 32 }),
      h("div", null, h("h3", null, h("button", { type: "button", class: "ob-plink", onClick: () => platform.navigate(`/episode/${e.uri.split(":")[2]}`) }, e.name)), h("p", null, e.desc),
        h("small", { class: "ob-muted" }, [e.date ? new Date(e.date).toLocaleDateString(loc, { dateStyle: "medium" }) : "", done ? t("show.done") : e.done > 0 ? t("show.left", { t: formatDuration(left, loc) }) : formatDuration(e.ms, loc), e.video ? t("det.video") : ""].filter(Boolean).join(" · ")),
        !done && e.done > 0 && e.ms ? h("div", { class: "ob-dl-bar", "aria-hidden": "true" }, h("i", { style: `width:${Math.min(100, (e.done / e.ms) * 100)}%` })) : null),
      downloadButton(ctx, e.uri, scope), IconButton(now && !s.isPaused ? "pause" : "play", `${t(now && !s.isPaused ? "dock_pause" : "home.action.play")}: ${e.name}`, () => { if (now) platform.togglePlay(); else platform.play(e.uri); }, { size: 24, fill: true, disabled: !e.playable }));
  };
  const paint = () => {
    const shown = eps.filter((e) => (!q || fold(`${e.name} ${e.desc}`).includes(q)) && (only === "all" || e.state !== "COMPLETED"));
    if (order === "old") shown.reverse();
    replace(list, ...(shown.length ? shown.map(row) : [h("div", { class: "ob-page-empty" }, h("strong", null, t(busy || next < total ? "loading" : "show.none")))]));
    replace(end, next < total ? Button(t("show.more", { n: total - next }), () => void more()) : null);
  };
  void P().ShowAPI.getMetadata(uri).then(async (m: any) => {
    await more();
    if (scope.isDisposed) return;
    const image = img(m.coverArt), name = sanitizeText(m.name, 300), desc = h("p", { class: "ob-hero-desc" }, sanitizeText(m.description, 1200));
    let saved = (await P().LibraryAPI.contains(uri).catch(() => [null]))?.[0] ?? null;
    const find = h("input", { type: "search", class: "ob-input ob-page-find", placeholder: t("show.find"), "aria-label": t("show.find") });
    find.addEventListener("input", () => { q = fold(find.value.trim()); paint(); if (q) void all(); });
    const paintBar = () => {
      const menu = IconButton("more", t("dock_overflow"), () => openPopoverMenu(menu, [...entityMenuItems(ctx, uri, undefined, { name, subtitle: sanitizeText(m.publisherName, 120), image }).filter((i) => i.iconName !== "openNew"), { label: t("page.native"), iconName: "swap", onSelect: () => ctx.store.update({ pageViews: { ...ctx.store.get().pageViews, show: false } }) }]), { size: 24, className: "ob-page-ic" });
      replace(bar, h("button", { type: "button", class: "ob-play-lg", "aria-label": t("home.action.play"), onClick: () => platform.play(uri) }, icon("play", { size: 28, fill: true })),
        saved === null ? null : Button(t(saved ? "prf.unfollow" : "prf.follow"), () => { const on = !saved; void change(ctx, () => P().LibraryAPI[on ? "add" : "remove"]({ uris: [uri] }), t(on ? "page.saved" : "page.unsaved")).then((ok) => { if (ok) { saved = on; paintBar(); } }); }), client.canDownload(uri) ? downloadButton(ctx, uri, scope) : null, menu, h("span", { class: "ob-page-gap" }), find,
        Segmented(only, [["all", t("show.all")], ["open", t("show.open")]], (v) => { only = v; paint(); if (v === "open") void all(); }), Segmented(order, [["new", t("show.newest")], ["old", t("show.oldest")]], (v) => { order = v; if (v === "old") void all(); paint(); }));
    };
    paintBar(); paint();
    const rating = m.rating?.averageRating, avg = rating?.showAverage ? Number(rating.average) : 0;
    replace(root, h("header", { class: "ob-hero" }, h("div", { class: "ob-hero-art" }, image ? h("img", { src: image, alt: "" }) : icon("audio", { size: 40 })), h("div", { class: "ob-hero-txt" }, h("span", { class: "ob-hero-kind" }, t("home.kind.show")), h("h1", { class: name.length > 38 ? "is-long" : name.length > 20 ? "is-mid" : "" }, name), desc, h("div", { class: "ob-hero-facts" }, ...[sanitizeText(m.publisherName, 120), t("show.count", { n: total }), avg ? `★ ${avg.toFixed(1)}` : ""].filter(Boolean).map((x) => h("span", null, x))))), bar, list, end);
    ctx.ready();
    let last = platform.snapshot().track?.uri;
    const state = () => { const cur = platform.snapshot().track?.uri; if (cur === last && !eps.some((e) => e.uri === cur)) return; last = cur; paint(); };
    scope.add(platform.events.on("song", state)); scope.add(platform.events.on("playpause", state));
  }).catch((e: unknown) => ctx.giveUp(e));
}
