/**
 * Draws Obsidian's own pages over Spotify's. Spotify's page stays mounted underneath but is not rendered, so its router, menus and
 * deep links keep working, and any page that cannot be loaded (or is switched off in Settings) is simply Spotify's own again.
 */
import { h, replace } from "../core/dom.ts";
import { Scope } from "../core/lifecycle.ts";
import { q } from "../platform/selectors.ts";
import type { HistoryService } from "../history/service.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { ConfigStore } from "../state/store.ts";
import type { PageView } from "../state/config.ts";
import { LIKED } from "./source.ts";
import { t } from "../i18n/index.ts";
import { icon } from "../icons/index.ts";
import { Button } from "../components/ui.ts";
import { mountCollection } from "./collection.ts";
import { mountArtist } from "./artist.ts";
import { mountSearch } from "./search.ts";
import { mountBrowse } from "./browse.ts";
import { mountProfile } from "./profile.ts";
import { mountShow } from "./show.ts";
import { mountRadar } from "../radar/ui/view.ts";
import { watchNativeArtist } from "../radar/entry.ts";
import type { ClientServices } from "../platform/client.ts";

export interface PageDeps { platform: SpotifyPlatform; store: ConfigStore; history: HistoryService; client: ClientServices; openSettings: (category?: string) => void; openInsights: () => void }
export interface PageContext extends PageDeps {
  uri: string;
  scope: Scope;
  /** The scrolling element of the page. */
  root: HTMLElement;
  /** Nothing to show: Spotify's own page takes over. */
  giveUp: (reason: unknown) => void;
  /** Call once the first content is in place, so the old scroll position can be restored. */
  ready: () => void;
}
export interface Target { view: PageView | "radar"; uri: string }

export function resolve(path: string): Target | null {
  const p = path.split("?")[0].split("/").filter(Boolean);
  if (/^intl-/.test(p[0] ?? "")) p.shift();
  if (p[0] === "search") {
    if (p.length === 1) return { view: "browse", uri: "spotify:page:all" };
    let words = p[1];
    try { words = decodeURIComponent(words); } catch { /* a broken address is searched as it is */ }
    return { view: "search", uri: `spotify:search:${words}` };
  }
  if (p.length !== 2) return null;
  if (p[0] === "genre" || p[0] === "section") return { view: "browse", uri: `spotify:${p[0] === "genre" ? "page" : "section"}:${p[1]}` };
  if (p[0] === "collection" && p[1] === "tracks") return { view: "liked", uri: LIKED };
  if (p[0] === "user") return { view: "profile", uri: `spotify:user:${p[1]}` };
  if (p[0] === "show") return { view: "show", uri: `spotify:show:${p[1]}` };
  return p[0] === "playlist" || p[0] === "album" || p[0] === "artist" ? { view: p[0], uri: `spotify:${p[0]}:${p[1]}` } : null;
}

export class PageHost {
  private scope = new Scope("pages");
  private page: { target: Target; scope: Scope; root: HTMLElement; update?: (t: Target) => boolean } | null = null;
  private positions = new Map<string, number>();
  /** Pages that failed since the last reload are left to Spotify, instead of failing again on every visit. */
  private failed = new Set<string>();
  private offline = false;
  private native: (() => void) | null = null;
  private deps: PageDeps;

  constructor(deps: PageDeps) { this.deps = deps; }

  init(): void {
    this.scope.add(this.deps.platform.events.on("route", () => this.sync()));
    this.scope.add(this.deps.platform.events.on("online", (up) => { if (up) { this.failed.clear(); this.sync(this.offline); } }));
    this.scope.add(this.deps.store.events.on("change", ({ keys }) => { if (keys.includes("pageViews") || keys.includes("language") || keys.includes("radar")) this.sync(keys.includes("language") || (keys.includes("radar") && this.page?.target.view === "artist")); }));
    this.sync();
  }

  /** The route's page, or Radar over an artist: `/artist/<id>?radar`. Radar does not depend on Obsidian's artist page. */
  private target(): { target: Target; on: boolean } | null {
    const target: Target | null = resolve(this.deps.platform.route());
    if (!target) return null;
    const cfg = this.deps.store.get();
    if (target.view === "artist" && cfg.radar.enabled && new URLSearchParams(this.deps.platform.search()).has("radar")) return { target: { view: "radar", uri: target.uri }, on: true };
    return { target, on: cfg.pageViews[target.view as PageView] && !this.failed.has(target.uri) };
  }

  sync(force = false): void {
    const found = this.target(), target = found?.target ?? null, on = found?.on === true;
    // Spotify's own artist page gets the Radar button when Obsidian's is not drawn
    this.native?.();
    this.native = null;
    const cfg = this.deps.store.get();
    if (!on && target?.view === "artist" && cfg.radar.enabled && cfg.radar.entry) this.native = watchNativeArtist(this.deps.platform, target.uri);
    if (on && !force && this.page?.target.uri === target!.uri && this.page.target.view === target!.view && this.page.root.isConnected) return;
    // the next query of a search keeps its page, so the results change without a flash
    if (on && !force && this.page?.update && this.page.target.view === target!.view && this.page.root.isConnected && this.page.update(target!)) { this.page.target = target!; return; }
    this.close();
    if (!on) return;
    const host = q("mainView");
    if (!host) { this.scope.timeout(() => this.sync(), 120); return; } // Spotify is still building the shell
    this.open(target!, host);
  }

  private open(target: Target, host: HTMLElement): void {
    const scope = new Scope(`page:${target.view}`);
    const root = h("main", { class: `ob-page is-${target.view}`, tabindex: "-1" }, skeleton(target.view));
    const page: NonNullable<PageHost["page"]> = this.page = { target, scope, root };
    document.documentElement.setAttribute("data-ob-page", target.view);
    host.append(root);
    const ctx: PageContext = {
      ...this.deps, uri: target.uri, scope, root,
      giveUp: (reason) => {
        if (scope.isDisposed) return;
        if (navigator.onLine === false) { this.waitForNetwork(page); return; } // Spotify's own page would be just as empty
        console.warn(`[Obsidian] ${target.view} page left to Spotify`, reason);
        this.failed.add(target.uri);
        this.close();
      },
      ready: () => { const y = this.positions.get(`${target.view}:${target.uri}`); if (y && !scope.isDisposed) root.scrollTop = y; },
    };
    scope.timeout(() => { if (navigator.onLine === false && root.querySelector(".ob-page-wait")) this.waitForNetwork(page); }, 1500);
    try {
      if (target.view === "radar") mountRadar(ctx);
      else if (target.view === "search") page.update = mountSearch(ctx);
      else (target.view === "browse" ? mountBrowse : target.view === "profile" ? mountProfile : target.view === "show" ? mountShow : target.view === "artist" ? mountArtist : mountCollection)(ctx);
    } catch (e) { ctx.giveUp(e); }
  }

  /** Says why nothing is shown. The page opens by itself when the connection returns. */
  private waitForNetwork(page: NonNullable<PageHost["page"]>): void {
    page.scope.dispose();
    replace(page.root, h("div", { class: "ob-page-empty is-tall", role: "alert" }, icon("info", { size: 32 }), h("strong", null, t("page.offline")), h("span", null, t("page.offlineHint")), Button(t("retry"), () => this.sync(true))));
    this.offline = true;
  }

  private close(): void {
    this.offline = false;
    const p = this.page;
    document.documentElement.removeAttribute("data-ob-page");
    if (!p) return;
    this.page = null;
    const key = `${p.target.view}:${p.target.uri}`;
    this.positions.delete(key);
    if (p.root.scrollTop > 0) this.positions.set(key, p.root.scrollTop);
    if (this.positions.size > 40) this.positions.delete(this.positions.keys().next().value!);
    p.scope.dispose();
    p.root.remove();
  }

  dispose(): void { this.native?.(); this.close(); this.scope.dispose(); }
}

function skeleton(view: Target["view"]): HTMLElement {
  if (view === "search" || view === "browse") return h("div", { class: "ob-page-wait", "aria-busy": "true" }, h("span", { class: "ob-sk", style: "width:260px;height:34px;margin:12px 0 28px" }), h("div", { class: "ob-egrid" }, ...Array.from({ length: 12 }, () => h("span", { class: "ob-sk ob-sk-card" }))));
  return h("div", { class: "ob-page-wait", "aria-busy": "true" }, h("div", { class: "ob-hero" }, h("span", { class: "ob-hero-art ob-sk" }), h("div", { class: "ob-hero-txt" }, h("span", { class: "ob-sk", style: "width:120px;height:14px" }), h("span", { class: "ob-sk", style: "width:min(60%,420px);height:52px" }), h("span", { class: "ob-sk", style: "width:220px;height:14px" }))),
    ...Array.from({ length: 8 }, () => h("span", { class: "ob-sk ob-sk-row" })));
}
