/**
 * The search field in the top bar with its own drop-down. Spotify's field stays in the page but is not shown, so there is only ever
 * one list. The focus never leaves the field; an answer is used only if it belongs to the text that is still there.
 */
import { h, replace, setAttr } from "../core/dom.ts";
import { Scope } from "../core/lifecycle.ts";
import { icon } from "../icons/index.ts";
import type { IconName } from "../icons/map.ts";
import { t } from "../i18n/index.ts";
import { openEntityMenu } from "../components/entityMenu.ts";
import type { SpotifyEntity, SpotifyPlatform } from "../platform/spotify.ts";
import type { ClientServices } from "../platform/client.ts";
import type { ConfigStore } from "../state/store.ts";
import { fold } from "../pages/model.ts";
import { recentSearches, suggest } from "../pages/find.ts";

const KEY = "obsidian:search-history";
const DELAY = 160;
export interface SearchAction { label: string; icon: IconName; run: () => void }
interface Entry { el: HTMLElement; run: () => void; play?: () => void }

export class SearchBox {
  private view: Scope | null = null;
  private el: HTMLElement | null = null;
  private input = h("input", { type: "text", class: "ob-search-in", role: "combobox", spellcheck: "false", autocomplete: "off", "aria-autocomplete": "list", "aria-expanded": "false", "aria-controls": "ob-search-list" });
  private drop = h("div", { class: "ob-search-drop", id: "ob-search-list", role: "listbox", hidden: true });
  private clear = h("button", { type: "button", class: "ob-search-x", hidden: true });
  private entries: Entry[] = [];
  private at = -1;
  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private past: string[] = [];
  private deps: { platform: SpotifyPlatform; store: ConfigStore; client?: ClientServices; actions: () => SearchAction[] };

  // Last field: if building the elements above fails, no scope is left open.
  private scope = new Scope("search-box");

  constructor(deps: SearchBox["deps"]) {
    this.deps = deps;
    try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); if (Array.isArray(v)) this.past = v.filter((x) => typeof x === "string").slice(0, 12); } catch { /* the history lasts for this session */ }
  }

  init(): void {
    this.sync();
    this.scope.add(this.deps.store.events.on("change", ({ keys }) => { if (keys.includes("searchOwn") || keys.includes("language")) { this.unmount(); this.sync(); } }));
    this.scope.interval(() => { if (!this.el?.isConnected) this.sync(); }, 2000);
    // Ctrl+L is Spotify's shortcut for its field
    this.scope.on(document, "keydown", (e) => { if (this.el?.isConnected && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "l") { e.preventDefault(); e.stopPropagation(); this.input.focus(); this.input.select(); } }, true);
  }
  private sync(): void {
    const on = this.deps.store.get().searchOwn;
    document.documentElement.toggleAttribute("data-ob-search-own", on);
    const native = on ? document.querySelector<HTMLElement>(".main-globalNav-searchInputContainer") : null;
    if (!native) return;
    this.unmount();
    this.mount(native);
  }
  private unmount(): void { this.close(); this.view?.dispose(); this.view = null; this.el?.remove(); this.el = null; }

  private mount(native: HTMLElement): void {
    const s = this.view = new Scope("search-box-view"), { platform } = this.deps;
    setAttr(this.input, "placeholder", t("find.placeholder"));
    setAttr(this.input, "aria-label", t("find.placeholder"));
    setAttr(this.clear, "aria-label", t("find.clear"));
    replace(this.clear, icon("close", { size: 20 }));
    this.el = h("div", { class: "ob-search", role: "search" }, icon("search", { size: 20 }), this.input, this.clear,
      h("button", { type: "button", class: "ob-search-x", title: t("browse.title"), "aria-label": t("browse.title"), onClick: () => { this.close(); platform.navigate("/search"); } }, icon("grid", { size: 20 })), this.drop);
    native.after(this.el);
    s.on(this.input, "focus", () => this.open());
    s.on(this.input, "click", () => this.open());
    s.on(this.input, "input", () => { this.clear.hidden = !this.input.value; this.open(); });
    s.on(this.input, "keydown", (e) => this.key(e));
    s.on(this.clear, "click", () => { this.input.value = ""; this.clear.hidden = true; this.input.focus(); this.open(); });
    s.on(this.drop, "mousedown", (e) => e.preventDefault()); // keeps the focus in the field
    s.on(document, "pointerdown", (e) => { const n = e.target as Element; if (!this.drop.hidden && !this.el?.contains(n) && !n.closest?.(".ob-menu")) this.close(); }, true);
    s.on(this.el, "focusout", (e) => { const to = e.relatedTarget as Node | null; if (to && !this.el?.contains(to) && !(to as Element).closest?.(".ob-menu")) this.close(); });
    s.on(window, "blur", () => this.close());
    const follow = () => {
      const m = /^\/search\/([^/?]+)/.exec(platform.route().replace(/^\/intl-[^/]+/, ""));
      if (document.activeElement === this.input && !this.drop.hidden) return; // someone is typing
      let q = "";
      try { q = m ? decodeURIComponent(m[1]) : ""; } catch { /* a broken address */ }
      this.input.value = q;
      this.clear.hidden = !q;
    };
    s.add(platform.events.on("route", follow));
    follow();
  }

  private open(): void {
    if (this.drop.hidden) { this.drop.hidden = false; setAttr(this.input, "aria-expanded", "true"); }
    clearTimeout(this.timer);
    const q = this.input.value.trim(), n = ++this.seq;
    if (!q) { this.paintEmpty([]); void recentSearches(this.deps.platform).then((r) => { if (n === this.seq && r.length) this.paintEmpty(r); }, () => undefined); return; }
    // keep the old hits on screen until the new ones arrive, but let "search for…" follow every key
    this.paintFor(q, null);
    this.timer = setTimeout(() => { void suggest(this.deps.platform, q.toLowerCase()).then((r) => { if (n === this.seq) this.paintFor(q, r); }, () => { if (n === this.seq) this.paintFor(q, { words: [], hits: [] }, true); }); }, DELAY);
  }
  close(): void {
    clearTimeout(this.timer);
    this.seq++;
    this.last = null;
    this.drop.hidden = true;
    this.at = -1;
    setAttr(this.input, "aria-expanded", "false");
    setAttr(this.input, "aria-activedescendant", null);
  }

  private last: { words: string[]; hits: SpotifyEntity[] } | null = null;
  private option(ic: Node, label: string, sub: string, run: () => void, o: { play?: () => void; menu?: (e: MouseEvent) => void; remove?: () => void } = {}): HTMLElement {
    const i = this.entries.length;
    const el = h("div", { class: "ob-search-opt", role: "option", id: `ob-so-${i}`, "aria-selected": "false", onClick: () => { this.close(); run(); }, onContextmenu: o.menu, onMousemove: () => this.mark(i) },
      ic, h("span", { class: "ob-search-txt" }, h("strong", null, label), sub ? h("small", null, sub) : null),
      o.play ? h("button", { type: "button", tabindex: "-1", class: "ob-search-x", "aria-label": `${t("home.action.play")}: ${label}`, onClick: (e: MouseEvent) => { e.stopPropagation(); o.play!(); } }, icon("play", { size: 20, fill: true })) : null,
      o.remove ? h("button", { type: "button", tabindex: "-1", class: "ob-search-x", "aria-label": `${t("find.forget")}: ${label}`, onClick: (e: MouseEvent) => { e.stopPropagation(); o.remove!(); } }, icon("close", { size: 16 })) : null);
    this.entries.push({ el, run: () => { this.close(); run(); }, play: o.play });
    return el;
  }
  private entity(e: SpotifyEntity): HTMLElement {
    const { platform } = this.deps, path = platform.uriToPath(e.uri);
    const art: HTMLElement = h("span", { class: `ob-search-art${e.type === "artist" || e.type === "user" ? " is-round" : ""}` }, e.image ? h("img", { src: e.image, alt: "", decoding: "async", onError: () => replace(art, icon("audio", { size: 20 })) }) : icon("audio", { size: 20 }));
    const play = /^spotify:(user|genre|page)/.test(e.uri) ? undefined : () => platform.play(e.uri);
    return this.option(art, e.name, [t(`find.type.${e.type}`), e.subtitle].filter(Boolean).join(" · "), () => { if (e.type === "track") play!(); else if (path) platform.navigate(path); }, {
      play, menu: (ev) => { ev.preventDefault(); ev.stopPropagation(); openEntityMenu(this.deps, e.uri, ev, undefined, { name: e.name, subtitle: e.subtitle, image: e.image ?? "" }); },
    });
  }
  private word(q: string, ic: IconName, own = false): HTMLElement {
    return this.option(icon(ic, { size: 20 }), q, "", () => this.go(q), own ? { remove: () => { this.remember(q, true); this.open(); } } : {});
  }
  private part(title: string, kids: (HTMLElement | null)[], action?: HTMLElement): HTMLElement | null {
    const l = kids.filter((x): x is HTMLElement => !!x);
    return l.length ? h("div", { class: "ob-search-part", role: "group", "aria-label": title }, h("header", null, h("span", null, title), action ?? null), ...l) : null;
  }
  private show(...parts: (HTMLElement | null)[]): void {
    replace(this.drop, ...parts, h("footer", { class: "ob-search-foot", "aria-hidden": "true" }, h("kbd", null, "↑↓"), t("find.key.move"), h("kbd", null, "Enter"), t("find.key.open"), h("kbd", null, "Ctrl+Enter"), t("find.key.play")));
    this.at = -1;
    setAttr(this.input, "aria-activedescendant", null);
  }
  private paintEmpty(recent: SpotifyEntity[]): void {
    this.entries = [];
    this.last = null;
    const pins = this.deps.store.get().pins.slice(0, 5).map((p) => ({ uri: p.uri, name: p.name, subtitle: p.subtitle ?? "", image: p.image ?? "", type: p.uri.split(":")[1] }) as SpotifyEntity);
    this.show(
      this.part(t("find.history"), this.past.slice(0, 5).map((q) => this.word(q, "history", true)), h("button", { type: "button", tabindex: "-1", class: "ob-plink", onClick: () => { this.past = []; this.save(); this.open(); } }, t("find.forgetAll"))),
      this.part(t("find.recent"), recent.slice(0, 6).map((e) => this.entity(e))),
      this.part(t("find.pins"), pins.map((e) => this.entity(e))),
      this.part(t("find.actions"), this.deps.actions().slice(0, 4).map((a) => this.option(icon(a.icon, { size: 20 }), a.label, "", a.run))),
    );
  }
  private paintFor(q: string, r: { words: string[]; hits: SpotifyEntity[] } | null, failed = false): void {
    this.entries = [];
    if (r) this.last = r;
    const got = r ?? this.last, f = fold(q), same = (x: string) => fold(x) === f;
    const words = [...new Set([...this.past.filter((x) => fold(x).startsWith(f)), ...(got?.words ?? [])])].filter((x) => !same(x)).slice(0, 4);
    const acts = q.length > 1 ? this.deps.actions().filter((a) => fold(a.label).split(/\s+/).some((w) => w.startsWith(f)) || fold(a.label).startsWith(f)).slice(0, 3) : [];
    this.show(
      h("div", { class: "ob-search-part" }, this.option(icon("search", { size: 20 }), t("find.for", { q }), "", () => this.go(q)), ...words.map((w) => this.word(w, this.past.includes(w) ? "history" : "search"))),
      failed ? h("p", { class: "ob-search-note", role: "alert" }, t("find.failed")) : null,
      this.part(t("find.quick"), (got?.hits ?? []).slice(0, 7).map((e) => this.entity(e))),
      this.part(t("find.actions"), acts.map((a) => this.option(icon(a.icon, { size: 20 }), a.label, "", a.run))),
    );
  }

  private mark(i: number): void {
    if (i === this.at) return;
    const old = this.entries[this.at]?.el, el = this.entries[i]?.el;
    if (old) { old.classList.remove("is-on"); setAttr(old, "aria-selected", "false"); }
    this.at = el ? i : -1;
    if (el) { el.classList.add("is-on"); setAttr(el, "aria-selected", "true"); }
    setAttr(this.input, "aria-activedescendant", el ? el.id : null);
  }
  private key(e: KeyboardEvent): void {
    if (e.isComposing) return;
    e.stopPropagation(); // Spotify's and Obsidian's shortcuts do not apply while typing
    const n = this.entries.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (this.drop.hidden) { this.open(); return; }
      const down = e.key === "ArrowDown";
      this.mark(this.at < 0 ? (down ? 0 : n - 1) : (this.at + (down ? 1 : -1) + n) % n);
      this.entries[this.at]?.el.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      const x = this.drop.hidden ? undefined : this.entries[this.at];
      if (x && (e.ctrlKey || e.metaKey) && x.play) { x.play(); this.close(); } else if (x) x.run(); else if (this.input.value.trim()) this.go(this.input.value.trim());
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (!this.drop.hidden) this.close(); else this.input.blur();
    } else if (e.key === "Tab") this.close();
  }

  private go(q: string): void {
    this.input.value = q;
    this.clear.hidden = false;
    this.remember(q);
    this.close();
    this.deps.platform.navigate(`/search/${encodeURIComponent(q)}`);
  }
  private remember(q: string, drop = false): void { this.past = [...(drop ? [] : [q]), ...this.past.filter((x) => fold(x) !== fold(q))].slice(0, 12); this.save(); }
  private save(): void { try { localStorage.setItem(KEY, JSON.stringify(this.past)); } catch { /* session only */ } }

  dispose(): void { this.unmount(); this.scope.dispose(); document.documentElement.removeAttribute("data-ob-search-own"); }
}
