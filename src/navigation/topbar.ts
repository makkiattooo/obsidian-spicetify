/**
 * Obsidian's top bar. Three zones hold the items the user chose; Spotify's own search field stays the middle anchor, because its page
 * listens to it. Spotify's buttons are hidden, not removed, and everything hidden here is still in the "more" menu and the palette.
 * The three-dot menu on the left and the window buttons on the right are drawn by Windows and Spotify's shell outside the page: the bar
 * only leaves room for them.
 */
import { h, replace, setAttr } from "../core/dom.ts";
import { Scope } from "../core/lifecycle.ts";
import type { ActionRegistry, KeyService } from "../core/actions.ts";
import { TOPBAR_ACTION } from "../core/catalog.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { t } from "../i18n/index.ts";
import { menuLine, openPopoverMenu, type MenuItem } from "../components/ui.ts";
import type { ClientServices } from "../platform/client.ts";
import { q } from "../platform/selectors.ts";
import type { ReleaseInfo } from "../core/updater.ts";
import type { ConfigStore } from "../state/store.ts";
import { TOP_ITEMS } from "../state/studio.ts";

export interface TopbarDeps { store: ConfigStore; registry: ActionRegistry; keys: KeyService; client: ClientServices; customize: () => void }
const ICON: Record<string, IconName> = { library: "leftClose", panel: "rightClose", palette: "palette", account: "account", theme: "colors", home: "home", browse: "grid", marketplace: "store" };
/** Goes first into the menu when the window gets narrow. */
const LEAVES = ["theme", "profiles", "history", "insights", "downloads", "marketplace", "cinematic", "friends", "panel", "library", "palette", "browse", "forward", "notifications", "settings"];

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
      else if (this.dropped.length) this.fit();
    }, 1500);
    this.scope.add(this.d.store.events.on("change", ({ keys }) => { if (keys.includes("topbar") || keys.includes("language") || keys.includes("searchOwn")) this.sync(); else if (keys.includes("keys")) this.paint(); }));
    this.scope.on(window, "resize", () => this.fit());
    this.scope.add(this.d.client.events.on("private", () => this.paint()));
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
      { label: t("update_reload"), hint: label, iconName: "refresh", onSelect: () => window.location.reload() },
      { label: t("update_open_release"), hint: t("update_install_hint"), iconName: "download", onSelect: () => void window.open(u.htmlUrl, "_blank", "noopener,noreferrer") },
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
  private face = "";
  private avatar(): HTMLElement | null {
    void this.d.client.me().then((m) => { if (m.image && m.image !== this.face) { this.face = m.image; this.paint(); } }).catch(() => undefined);
    return this.face ? h("img", { src: this.face, alt: "", decoding: "async" }) : null;
  }

  private paint(): void {
    if (!this.zones) return;
    const c = this.d.store.get().topbar, at = c.center.indexOf("search"), focus = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>(".ob-top [data-item], .ob-top-side [data-item]")?.dataset.item;
    const draw = (ids: string[]) => ids.map((id) => this.item(id)).filter((e): e is HTMLElement => !!e);
    replace(this.zones.left, ...draw(c.left));
    replace(this.before, ...draw(at < 0 ? c.center : c.center.slice(0, at)));
    replace(this.after, ...draw(at < 0 ? [] : c.center.slice(at + 1)));
    this.more = h("button", { type: "button", class: "ob-chrome-btn", "data-item": "more", title: t("top.more"), "aria-label": t("top.more"), "aria-haspopup": "menu", "aria-expanded": "false", onClick: () => openPopoverMenu(this.more!, this.menu(), "right") }, icon("more", { size: 20 }));
    replace(this.zones.right, this.newVersion(), this.privacy(), ...draw(c.right), this.more);
    const nav = this.zones.left.parentElement!;
    nav.classList.toggle("is-compact", c.compact);
    nav.classList.toggle("no-search", at < 0);
    nav.style.setProperty("--ob-top-icon", `${c.icon}px`);
    nav.style.setProperty("--ob-top-gap", `${c.gap}px`);
    if (focus) nav.querySelector<HTMLElement>(`[data-item="${CSS.escape(focus)}"]`)?.focus();
    this.fit();
  }

  /** Items leave one by one until nothing overlaps the window buttons or the search field. */
  private fit(): void {
    if (!this.zones) return;
    const nav = this.zones.left.parentElement as HTMLElement | null;
    if (!nav?.clientWidth) return;
    const all = [...nav.querySelectorAll<HTMLElement>("[data-item]")];
    for (const b of nav.querySelectorAll(".is-dropped")) b.classList.remove("is-dropped");
    this.dropped = [];
    const crowded = () => {
      const z = this.zones!, mid = z.center.getBoundingClientRect(), l = z.left.getBoundingClientRect(), r = z.right.getBoundingClientRect();
      const inner = Math.max(this.after.getBoundingClientRect().right, mid.right), first = this.before.childElementCount ? this.before.getBoundingClientRect().left : mid.left;
      return l.right + 8 > first || inner + 8 > r.left || r.width > nav.clientWidth * 0.5;
    };
    for (const id of [...all.map((b) => b.dataset.item!).filter((i) => i.startsWith("do:")), ...LEAVES]) {
      if (!crowded()) break;
      const b = all.find((x) => x.dataset.item === id);
      if (b) { b.classList.add("is-dropped"); this.dropped.push(id); }
    }
    if (this.dropped.length) for (const zone of [this.zones.left, this.before, this.after, this.zones.right]) trimSeparators(zone);
  }

  private menu(): MenuItem[] {
    const c = this.d.store.get().topbar, reg = this.d.registry, there = new Set([...c.left, ...c.center, ...c.right].filter((i) => !this.dropped.includes(i)));
    const entry = (id: string): MenuItem => ({ label: this.label(id), iconName: this.icon(id), shortcut: this.d.keys.hint(this.ref(id)), disabled: !reg.available(this.ref(id)), onSelect: () => reg.run(this.ref(id), this.more!) });
    const rest = [...this.dropped.filter((i) => i.startsWith("do:")), ...TOP_ITEMS.filter((i) => i !== "search" && !there.has(i) && (i !== "browse" || !there.has("search")))];
    return [...rest.map(entry), ...(rest.length ? [menuLine] : []), { label: t("top.customize"), iconName: "tune", onSelect: () => this.d.customize() }];
  }
  dispose(): void { this.unmount(); document.documentElement.removeAttribute("data-ob-top"); this.scope.dispose(); }
}
