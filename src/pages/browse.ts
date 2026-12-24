/** Browse: all categories, one category, or one of its sections in full. */
import { h, replace, setAttr } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { Button } from "../components/ui.ts";
import type { SpotifyEntity } from "../platform/spotify.ts";
import { browseAll, browsePage, browseSection, recentSearches, type BrowseSection, type Category } from "./find.ts";
import { fold } from "./model.ts";
import { cardGrid, expandable, navRow, section } from "./cards.ts";
import type { PageContext } from "./view.ts";

const tile = (ctx: PageContext, c: Category): HTMLElement => h("button", { type: "button", class: "ob-cat", style: c.color ? `--c:${c.color}` : undefined, "data-name": fold(c.name), onClick: () => { const p = ctx.platform.uriToPath(c.uri); if (p) ctx.platform.navigate(p); } },
  h("strong", null, c.name), c.image ? h("img", { src: c.image, alt: "", loading: "lazy", decoding: "async" }) : null);
const tiles = (ctx: PageContext, l: Category[]): HTMLElement => h("div", { class: "ob-cats" }, ...l.map((c) => tile(ctx, c)));

/** Narrows the page to what matches; sections without a match disappear. */
function finder(ctx: PageContext, scopeEl: () => HTMLElement): HTMLInputElement {
  const input = h("input", { type: "search", class: "ob-input ob-page-find", placeholder: t("browse.filter"), "aria-label": t("browse.filter") });
  const none = h("p", { class: "ob-page-empty", hidden: true }, t("lib.noMatch"));
  ctx.scope.on(input, "input", () => {
    const words = fold(input.value).split(/\s+/).filter(Boolean), box = scopeEl();
    box.classList.toggle("is-filtered", words.length > 0);
    let any = false;
    for (const x of box.querySelectorAll<HTMLElement>(".ob-cat, .ob-ecard")) { x.dataset.name ??= fold(x.textContent ?? ""); x.hidden = !words.every((w) => x.dataset.name!.includes(w)); }
    for (const s of box.querySelectorAll<HTMLElement>(".ob-psec")) { s.hidden = words.length > 0 && !s.querySelector(".ob-cat:not([hidden]), .ob-ecard:not([hidden])"); any ||= !s.hidden; }
    none.hidden = any;
    if (!none.isConnected) box.append(none);
  });
  return input;
}

export function mountBrowse(ctx: PageContext): void {
  if (ctx.uri === "spotify:page:all") void home(ctx).catch(ctx.giveUp);
  else if (ctx.uri.startsWith("spotify:section:")) void whole(ctx).catch(ctx.giveUp);
  else void category(ctx).catch(ctx.giveUp);
}

async function home(ctx: PageContext): Promise<void> {
  const { platform, scope, root } = ctx;
  const all = await browseAll(platform);
  if (scope.isDisposed) return;
  const body = h("div", { class: "ob-find-body" }), recent = h("div");
  replace(body, recent, section("cats", t("browse.all"), tiles(ctx, all)));
  replace(root, h("header", { class: "ob-find-head" }, h("h1", { class: "ob-find-h" }, t("browse.title")), h("div", { class: "ob-find-tools" }, finder(ctx, () => body))), body);
  ctx.ready();
  const r = await recentSearches(platform).catch(() => [] as SpotifyEntity[]);
  if (!scope.isDisposed && r.length) replace(recent, section("recent", t("find.recent"), cardGrid(ctx, r, { rows: 1 })));
}

async function category(ctx: PageContext): Promise<void> {
  const { platform, scope, root, uri } = ctx;
  const page = await browsePage(platform, uri);
  if (scope.isDisposed) return;
  if (!page.sections.length) { ctx.giveUp("nothing Obsidian can show"); return; }
  const body = h("div", { class: "ob-find-body" }), nav = h("nav", { class: "ob-page-nav", "aria-label": t("artist.sections") });
  const make = (s: BrowseSection): HTMLElement => {
    const title = s.title || t("browse.more");
    if (s.categories.length) return section(s.uri.slice(-8), title, tiles(ctx, s.categories));
    const el = expandable(ctx, s.uri.slice(-8), title, s.cards)!;
    if (s.total > s.cards.length) { const b = el.querySelector(".ob-plink"); b?.replaceWith(h("button", { type: "button", class: "ob-plink", onClick: () => { const p = platform.uriToPath(s.uri); if (p) platform.navigate(p); } }, t("page.showAll"))); }
    return el;
  };
  const add = (list: BrowseSection[]) => {
    for (const s of list) {
      const el = make(s);
      body.append(el);
      if (s.title) nav.append(h("button", { type: "button", onClick: () => { root.scrollTop += el.getBoundingClientRect().top - root.getBoundingClientRect().top - 70; } }, s.title));
    }
  };
  replace(root, h("header", { class: `ob-hero is-browse${page.image ? " has-photo" : ""}`, style: page.color ? `--hero-tint:${page.color}` : undefined },
    page.image ? h("div", { class: "ob-hero-photo", style: `background-image:url("${page.image}")`, "aria-hidden": "true" }) : null,
    h("div", { class: "ob-hero-txt" }, h("span", { class: "ob-hero-kind" }, t("browse.title")), h("h1", null, page.title), page.subtitle ? h("p", { class: "ob-hero-desc" }, page.subtitle) : null)),
  h("div", { class: "ob-page-bar" }, finder(ctx, () => body), navRow(nav)), body);
  add(page.sections);
  ctx.ready();
  for (let at = 20; at < Math.min(page.total, 100) && !scope.isDisposed; at += 20) {
    const more = await browsePage(platform, uri, at).catch(() => null);
    if (!more || scope.isDisposed) return;
    add(more.sections);
  }
}

async function whole(ctx: PageContext): Promise<void> {
  const { platform, scope, root, uri } = ctx;
  let s = await browseSection(platform, uri), at = 50, busy = false;
  if (scope.isDisposed) return;
  if (!s.cards.length && !s.categories.length) { ctx.giveUp("empty section"); return; }
  const total = s.total, grid = s.categories.length ? tiles(ctx, s.categories) : cardGrid(ctx, s.cards), body = h("div", { class: "ob-find-body" }, h("section", { class: "ob-psec" }, grid)), seen = new Set(s.cards.map((c) => c.uri));
  replace(root, h("header", { class: "ob-find-head" }, h("h1", { class: "ob-find-h" }, s.title), h("div", { class: "ob-find-tools" }, finder(ctx, () => body))), body);
  ctx.ready();
  const more = async () => {
    if (busy || at >= total) return;
    busy = true;
    try {
      s = await browseSection(platform, uri, at);
      if (scope.isDisposed) return;
      at += 50;
      grid.append(...cardGrid(ctx, s.cards.filter((c) => !seen.has(c.uri) && !!seen.add(c.uri))).children, ...tiles(ctx, s.categories).children);
      setAttr(grid, "aria-busy", null);
    } catch { at = total; body.append(h("div", { class: "ob-page-empty" }, icon("info", { size: 24 }), t("find.failed"), Button(t("retry"), () => ctx.platform.navigate(ctx.platform.route())))); } finally { busy = false; }
  };
  scope.on(root, "scroll", () => { if (root.scrollTop + root.clientHeight > root.scrollHeight - 900) void more(); }, { passive: true });
}
