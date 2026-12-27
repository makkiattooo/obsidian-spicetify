/**
 * Obsidian's top bar. Three zones hold the items the user chose; Spotify's own search field stays the middle anchor, because its page
 * listens to it. Spotify's buttons are hidden, not removed, and everything hidden here is still in the "more" menu and the palette.
 * The three-dot menu on the left and the window buttons on the right are drawn by Windows and Spotify's shell outside the page: the bar
 * only leaves room for them.
 */
import { openUpdateDialog } from "../components/updateDialog.ts";
import { h, replace, setAttr } from "../core/dom.ts";
import { Scope } from "../core/lifecycle.ts";
import type { ActionRegistry, KeyService } from "../core/actions.ts";
import { TOPBAR_ACTION } from "../core/catalog.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { paintDownload } from "../downloads/view.ts";
import { t } from "../i18n/index.ts";
import { menuLine, openPopoverMenu, type MenuItem } from "../components/ui.ts";
import type { ClientServices } from "../platform/client.ts";
import { q } from "../platform/selectors.ts";
import type { ReleaseInfo } from "../core/updater.ts";
import type { ConfigStore } from "../state/store.ts";
import type { Config } from "../state/config.ts";
import { TOP_FIXED, TOP_ITEMS, topPriority, type TopPriority } from "../state/studio.ts";

export interface TopbarDeps { store: ConfigStore; registry: ActionRegistry; keys: KeyService; client: ClientServices; customize: () => void; notify: (message: string, error?: boolean) => void }
const ICON: Record<string, IconName> = { library: "leftClose", panel: "rightClose", palette: "palette", account: "account", theme: "colors", home: "home", browse: "grid", marketplace: "store" };
/** The narrowest search field (with its padding) that is still usable. */
const SEARCH_MIN = 200;
/** Leaves first → last; "critical" never leaves. */
const RANK: Record<TopPriority, number> = { menu: 0, low: 0, normal: 1, high: 2, critical: 3 };

const px = (v: string) => parseFloat(v) || 0;
const outer = (e: Element) => { const s = getComputedStyle(e); return e.getBoundingClientRect().width + px(s.marginLeft) + px(s.marginRight); };
/** What a row needs for its visible children, however wide flex has stretched or squeezed the row itself. */
function natural(row: Element, width: (e: Element) => number = outer): number {
  // by display, not by width: a part that flex has squeezed to nothing still needs its room
  const s = getComputedStyle(row), kids = [...row.children].filter((e) => { const k = getComputedStyle(e); return k.display !== "none" && !/^(absolute|fixed)$/.test(k.position); });
  return kids.reduce((n, e) => n + width(e), 0) + px(s.columnGap) * Math.max(0, kids.length - 1) + px(s.paddingLeft) + px(s.paddingRight);
}

/** A separator stays only when a visible button is left on both of its sides. */
function trimSeparators(zone: HTMLElement): void {
  let seen = false, pending: Element | null = null;
  for (const el of zone.children) {
    if (el.classList.contains("ob-top-sep")) {
      el.classList.add("is-dropped");
      if (seen) { pending = el; seen = false; }
    } else if (el.tagName === "BUTTON" && !el.classList.contains("is-dropped")) {
      pending?.classList.remove("is-dropped");
      pending = null;
      seen = true;
    }
  }
}

export interface BarZones { left: HTMLElement; center: HTMLElement; right: HTMLElement; before: HTMLElement; after: HTMLElement }
/**
 * Hides buttons only while the row's natural width really exceeds the bar: first tighter spacing, then the lowest priority first.
 * Edges are never compared, so stretched zones and fractional display scaling cannot make a wide window look full.
 * The bar and the editor's preview share it. Returns what was hidden.
 */
export function fitBar(nav: HTMLElement, z: BarZones, c: Config["topbar"]): string[] {
  const all = [...nav.querySelectorAll<HTMLElement>("[data-item]")], dropped: string[] = [];
  for (const b of nav.querySelectorAll(".is-dropped")) b.classList.remove("is-dropped");
  nav.classList.remove("is-tight");
  const search = !nav.classList.contains("no-search");
  const center = (section: Element) => {
    const s = getComputedStyle(section);
    return natural(z.center, (e) => (search && !e.classList.contains("ob-top-side") ? SEARCH_MIN : outer(e))) + px(s.paddingLeft) + px(s.paddingRight);
  };
  const over = () => {
    const s = getComputedStyle(nav), room = nav.clientWidth - px(s.paddingLeft) - px(s.paddingRight);
    return natural(nav, (e) => (e === z.left || e === z.right ? natural(e) : e.contains(z.center) ? center(e) : outer(e))) - px(s.paddingLeft) - px(s.paddingRight) > room + 1;
  };
  if (over()) {
    nav.classList.add("is-tight");
    const rank = (b: HTMLElement) => RANK[topPriority(c, b.dataset.item === "downloads-auto" ? "downloads" : b.dataset.item!)];
    // among equals the one furthest to the right goes first
    for (const b of all.reverse().sort((x, y) => rank(x) - rank(y))) {
      if (TOP_FIXED.includes(b.dataset.item!)) continue;
      if (rank(b) === RANK.critical || !over()) break;
      b.classList.add("is-dropped");
      dropped.push(b.dataset.item!);
    }
  }
  for (const zone of [z.left, z.before, z.after, z.right]) trimSeparators(zone);
  return dropped;
}

export class Topbar {
  private scope = new Scope("topbar");
  private zones: Record<"left" | "center" | "right", HTMLElement> | null = null;
  private before!: HTMLElement;
  private after!: HTMLElement;
  private more: HTMLButtonElement | null = null;
  private dropped: string[] = [];
  private news = false;
  private update: ReleaseInfo | null = null;
  private ro: ResizeObserver | null = null;
  private d: TopbarDeps;
  constructor(d: TopbarDeps) { this.d = d; }

  init(): void {
    this.before = h("div", { class: "ob-top-side is-before" });
    this.after = h("div", { class: "ob-top-side is-after" });
    this.sync();
    this.scope.interval(() => {
      if (this.d.store.get().topbar.own && (!this.zones?.left.isConnected || !this.before.isConnected)) this.sync();
      // a measurement taken while Spotify's bar was still settling must not hide buttons for good
      else { const nav = this.zones?.left.parentElement; if (nav && (this.dropped.length || nav.scrollWidth > nav.clientWidth)) this.fit(); }
    }, 1500);
    this.scope.add(this.d.store.events.on("change", ({ keys }) => { if (keys.includes("topbar") || keys.includes("language") || keys.includes("searchOwn")) this.sync(); else if (keys.includes("keys")) this.paint(); }));
    this.scope.on(window, "resize", () => this.fit());
    this.scope.add(this.d.client.events.on("private", () => this.paint()));
    this.scope.add(this.d.client.events.on("downloads", () => this.syncDownloads()));
    this.scope.add(this.d.client.events.on("progress", () => this.syncDownloads()));
    this.scope.add(this.d.client.events.on("downloadError", () => this.syncDownloads()));
    this.scope.timeout(() => { void this.d.client.hasNews().then((n) => this.setNews(n)); void this.d.client.me().then(() => this.paint()).catch(() => undefined); }, 1200);
    this.scope.interval(() => { if (!document.hidden) void this.d.client.hasNews().then((n) => this.setNews(n)); }, 15 * 60_000);
  }
  setNews(on: boolean): void { this.news = on; document.querySelectorAll(".ob-top [data-item='notifications']").forEach((b) => b.classList.toggle("has-news", on)); }

  /** A newer release was found: a button in the bar says so until Spotify is reloaded. */
  setUpdate(latest: ReleaseInfo): void { this.update = latest; this.paint(); }
  private newVersion(): HTMLElement | null {
    const u = this.update;
    if (!u) return null;
    const label = t("update_available", { v: u.version });
    const b = h("button", { type: "button", class: "ob-chrome-btn ob-top-update", title: label, "aria-label": label, "aria-haspopup": "menu", "aria-expanded": "false", onClick: () => openPopoverMenu(b, [
      { label: t("update_how"), hint: label, iconName: "download", onSelect: () => openUpdateDialog(u, this.d.notify) },
      { label: t("update_open_release"), hint: t("update_install_hint"), iconName: "store", onSelect: () => void window.open(u.htmlUrl, "_blank", "noopener,noreferrer") },
    ], "right") }, icon("refresh", { size: 20 }), h("span", null, u.version));
    return b;
  }

  /** Mounts the zones into Spotify's bar, or gives the bar back. */
  sync(): void {
    const c = this.d.store.get().topbar, nav = q("globalNav");
    const search = nav?.querySelector<HTMLElement>(".main-globalNav-searchContainer") ?? nav?.querySelector<HTMLElement>(".main-globalNav-searchSection");
    // Spotify's buttons are hidden only once ours can stand in their place
    const ready = c.own && !!nav && !!search;
    if (ready) document.documentElement.setAttribute("data-ob-top", ""); else document.documentElement.removeAttribute("data-ob-top");
    if (!ready || !nav || !search) { this.unmount(); return; }
    if (!this.zones || !this.zones.left.isConnected) {
      this.zones?.left.remove(); this.zones?.right.remove();
      this.zones = { left: h("div", { class: "ob-top is-left", role: "toolbar", "aria-label": t("top.left") }), center: search, right: h("div", { class: "ob-top is-right ob-chrome-actions", role: "toolbar", "aria-label": t("top.right") }) };
      nav.prepend(this.zones.left);
      nav.append(this.zones.right);
      this.ro?.disconnect();
      if (typeof ResizeObserver !== "undefined") { let w = 0; this.ro = new ResizeObserver(([e]) => { const n = Math.round(e.contentRect.width); if (n !== w) { w = n; this.fit(); } }); this.ro.observe(nav); }
    }
    if (this.before.parentElement !== search) search.prepend(this.before);
    if (this.after.parentElement !== search || search.lastElementChild !== this.after) search.append(this.after);
    this.paint();
  }
  private unmount(): void { this.ro?.disconnect(); this.ro = null; this.zones?.left.remove(); this.zones?.right.remove(); this.before?.remove(); this.after?.remove(); this.zones = null; }

  private label(id: string): string { return id.startsWith("do:") ? this.d.registry.label(id.slice(3)) : t(`top.item.${id}`); }
  private ref(id: string): string { return id.startsWith("do:") ? id.slice(3) : TOPBAR_ACTION[id] ?? ""; }
  private icon(id: string): IconName { return ICON[id] ?? this.d.registry.get(this.ref(id))?.icon ?? "more"; }

  private item(id: string): HTMLElement | null {
    if (id === "sep") return h("i", { class: "ob-top-sep", "aria-hidden": "true" });
    if (id === "space") return h("i", { class: "ob-top-space", "aria-hidden": "true" });
    const ref = this.ref(id);
    if (!ref || !this.d.registry.has(ref)) return null;
    const label = this.label(id), size = this.d.store.get().topbar.icon >= 22 ? 24 : this.d.store.get().topbar.icon <= 17 ? 16 : 20;
    const face = id === "account" ? this.avatar() : null;
    const b = h("button", { type: "button", class: `ob-chrome-btn${id === "settings" ? " ob-settings-trigger" : ""}${id === "notifications" && this.news ? " has-news" : ""}${face ? " is-face" : ""}`, "data-item": id, "data-action": ref, title: label, "aria-label": label, onClick: () => this.d.registry.run(ref, b) }, face ?? icon(this.icon(id), { size }));
    if (["account", "notifications", "friends", "downloads", "profiles"].includes(id)) { setAttr(b, "aria-haspopup", "dialog"); setAttr(b, "aria-expanded", "false"); }
    return b;
  }
  /** Shown only while Spotify's private session is on; its state comes from the client, never from here. */
  private privacy(): HTMLElement | null {
    const on = this.d.client.privateSession() === true;
    if (!on) return null;
    const b = h("button", { type: "button", class: "ob-chrome-btn ob-top-private", title: t("acc.privateOn"), "aria-label": t("acc.privateOn"), "aria-haspopup": "menu", "aria-expanded": "false", onClick: () => openPopoverMenu(b, [{ label: t("acc.privateEnd"), hint: t("acc.privateHint"), iconName: "lock", onSelect: () => void this.d.registry.run("account.private") }], "right") }, icon("lock", { size: 20, fill: true }));
    return b;
  }
  /** Dynamic download activity button in the top bar: reflects real native OfflineAPI state and progress. */
  private dlBtn: HTMLButtonElement | null = null;
  private downloadIndicator(): HTMLElement | null {
    const c = this.d.store.get().topbar;
    const pinned = [...c.left, ...c.center, ...c.right].includes("downloads") && topPriority(c, "downloads") !== "menu";
    const sum = this.d.client.downloadSummary();
    const busy = sum.active > 0 || sum.waiting > 0 || sum.percent !== null;
    if (!pinned && !busy && sum.failed === 0) { this.dlBtn = null; return null; }
    if (pinned) { this.dlBtn = null; return null; }
    const b = this.dlBtn = h("button", {
      type: "button",
      class: "ob-chrome-btn ob-top-dl",
      "data-item": "downloads-auto",
      "data-action": "downloads.open",
      "aria-haspopup": "dialog",
      "aria-expanded": "false",
      onClick: () => this.d.registry.run("downloads.open", b),
    });
    this.paintDownloadBtn(b);
    return b;
  }
  private paintDownloadBtn(b: HTMLElement): void {
    const sum = this.d.client.downloadSummary();
    const busy = sum.active > 0 || sum.waiting > 0 || sum.percent !== null;
    const failed = sum.failed > 0 && !busy;
    const done = !busy && !failed && sum.done > 0;
    b.classList.toggle("is-downloading", busy);
    b.classList.toggle("has-failed", failed);
    b.classList.toggle("is-done", done);
    const pct = sum.percent;
    const stateLabel = busy
      ? `${t("dl.downloading")}${pct !== null ? ` ${pct}%` : ""}${sum.totalItems > 0 ? ` (${sum.currentItem}/${sum.totalItems})` : ""}`
      : failed ? `${t("dl.title")} · ${t("dl.t.failed")} (${sum.failed})`
      : t("dl.title");
    b.title = stateLabel;
    setAttr(b, "aria-label", stateLabel);
    const size = this.d.store.get().topbar.icon >= 22 ? 24 : this.d.store.get().topbar.icon <= 17 ? 16 : 20;
    const ic = failed ? "error" : busy ? "download" : done ? "offlineDone" : "download";
    paintDownload(b, { busy, pct, icon: ic, size: busy ? 16 : size, fill: done });
    this.paintPercent(b, busy ? pct : null);
  }
  /**
   * The percentage that slides out to the left of the download button on hover. It lies over free space only, so nothing moves;
   * without that space the tooltip already says it. Room is measured once, when the pointer or the focus arrives.
   */
  private paintPercent(b: HTMLElement, pct: number | null): void {
    let out = b.querySelector<HTMLElement>(":scope > .ob-dl-pct");
    if (!out) {
      b.append((out = h("span", { class: "ob-dl-pct", "aria-hidden": "true" })));
      if (!b.dataset.peek) {
        b.dataset.peek = "1";
        const open = () => {
          const el = b.querySelector<HTMLElement>(":scope > .ob-dl-pct");
          if (!el?.textContent || !b.parentElement) return;
          let prev = b.previousElementSibling as HTMLElement | null;
          while (prev && !prev.offsetWidth) prev = prev.previousElementSibling as HTMLElement | null;
          const edge = prev ? prev.getBoundingClientRect().right : b.parentElement.getBoundingClientRect().left;
          b.classList.toggle("is-peek", b.getBoundingClientRect().left - edge >= el.offsetWidth);
        };
        const close = () => { if (!b.matches(":hover, :focus-visible")) b.classList.remove("is-peek"); };
        b.addEventListener("pointerenter", open);
        b.addEventListener("focus", () => { if (b.matches(":focus-visible")) open(); });
        b.addEventListener("pointerleave", () => b.classList.remove("is-peek"));
        b.addEventListener("blur", close);
      }
    }
    out.textContent = pct === null ? "" : `${Math.round(pct)}%`;
    if (pct === null) b.classList.remove("is-peek");
  }
  private syncDownloads(): void {
    if (!this.zones) return;
    const existing = this.zones.right.querySelector<HTMLElement>("[data-item='downloads'], [data-item='downloads-auto']")
      ?? this.zones.left.querySelector<HTMLElement>("[data-item='downloads']")
      ?? this.before.querySelector<HTMLElement>("[data-item='downloads']")
      ?? this.after.querySelector<HTMLElement>("[data-item='downloads']");
    const sum = this.d.client.downloadSummary();
    const busy = sum.active > 0 || sum.waiting > 0 || sum.percent !== null;
    if (existing) {
      if (existing.dataset.item === "downloads-auto" && !busy && sum.failed === 0) { this.paint(); return; }
      this.paintDownloadBtn(existing);
    } else if (busy || sum.failed > 0) {
      this.paint();
    }
  }
  private face = "";
  private avatar(): HTMLElement | null {
    void this.d.client.me().then((m) => { if (m.image && m.image !== this.face) { this.face = m.image; this.paint(); } }).catch(() => undefined);
    return this.face ? h("img", { src: this.face, alt: "", decoding: "async" }) : null;
  }

  private paint(): void {
    if (!this.zones) return;
    const c = this.d.store.get().topbar, at = c.center.indexOf("search"), focus = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>(".ob-top [data-item], .ob-top-side [data-item]")?.dataset.item;
    const draw = (ids: string[]) => ids.filter((id) => topPriority(c, id) !== "menu").map((id) => this.item(id)).filter((e): e is HTMLElement => !!e);
    replace(this.zones.left, ...draw(c.left));
    replace(this.before, ...draw(at < 0 ? c.center : c.center.slice(0, at)));
    replace(this.after, ...draw(at < 0 ? [] : c.center.slice(at + 1)));
    this.more = h("button", { type: "button", class: "ob-chrome-btn", "data-item": "more", title: t("top.more"), "aria-label": t("top.more"), "aria-haspopup": "menu", "aria-expanded": "false", onClick: () => openPopoverMenu(this.more!, this.menu(), "right") }, icon("more", { size: 20 }));
    replace(this.zones.right, this.newVersion(), this.downloadIndicator(), this.privacy(), ...draw(c.right), this.more);
    const dlExisting = this.zones.right.querySelector<HTMLElement>("[data-item='downloads']") ?? this.zones.left.querySelector<HTMLElement>("[data-item='downloads']") ?? this.before.querySelector<HTMLElement>("[data-item='downloads']") ?? this.after.querySelector<HTMLElement>("[data-item='downloads']");
    if (dlExisting) this.paintDownloadBtn(dlExisting);
    const nav = this.zones.left.parentElement;
    if (!nav) return; // Spotify took its bar away between two paints
    nav.classList.toggle("is-compact", c.compact);
    nav.classList.toggle("no-search", at < 0);
    nav.style.setProperty("--ob-top-icon", `${c.icon}px`);
    nav.style.setProperty("--ob-top-gap", `${c.gap}px`);
    if (focus) nav.querySelector<HTMLElement>(`[data-item="${CSS.escape(focus)}"]`)?.focus();
    this.fit();
  }

  private fit(): void {
    if (!this.zones) return;
    const nav = this.zones.left.parentElement as HTMLElement | null;
    if (!nav?.clientWidth) return;
    const was = new Set(this.dropped);
    this.dropped = fitBar(nav, { ...this.zones, before: this.before, after: this.after }, this.d.store.get().topbar);
    for (const b of nav.querySelectorAll<HTMLElement>("[data-item]")) if (was.has(b.dataset.item!) && !b.classList.contains("is-dropped")) b.animate?.([{ opacity: 0 }, { opacity: 1 }], 160);
  }

  /** Only what the user put here; buttons hidden for lack of room stay in Ctrl+K, settings and shortcuts. */
  private menu(): MenuItem[] {
    const c = this.d.store.get().topbar, reg = this.d.registry;
    const entry = (id: string): MenuItem => ({ label: this.label(id), iconName: this.icon(id), shortcut: this.d.keys.hint(this.ref(id)), disabled: !reg.available(this.ref(id)), onSelect: () => reg.run(this.ref(id), this.more!) });
    const mine = Object.keys(c.priority).filter((id) => id !== "search" && topPriority(c, id) === "menu" && reg.has(this.ref(id)));
    return [...mine.map(entry), ...(mine.length ? [menuLine] : []), { label: t("top.customize"), iconName: "tune", onSelect: () => this.d.customize() }];
  }
  dispose(): void { this.unmount(); document.documentElement.removeAttribute("data-ob-top"); this.scope.dispose(); }
}
