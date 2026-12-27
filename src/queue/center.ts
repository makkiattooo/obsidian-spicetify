/**
 * Obsidian Playback Center — Repaired & Integrated with LayoutEngine.
 * - Always attempts async PlayerAPI.getQueue() when Spicetify.Queue is empty.
 * - Header controls: Swap side, Cinematic mode, Native Spotify panel fallback, Collapse.
 * - Never renders an empty void: explicit loading, empty, error, or native fallback.
 */
import { nowPlayingView } from "./nowPlaying.ts";
import type { VideoService } from "../playback/video.ts";
import { clear, h } from "../core/dom.ts";
import { formatClock, formatDuration } from "../core/format.ts";
import { Scope } from "../core/lifecycle.ts";
import { icon, setIcon } from "../icons/index.ts";
import { locale, t, tp } from "../i18n/index.ts";
import { q } from "../platform/selectors.ts";
import type { LyricsResult, SpotifyPlatform, PlayerSnapshot } from "../platform/spotify.ts";
import { artistLine, type Track } from "../platform/track.ts";
import { morph } from "../dashboard/morph.ts";
import type { ClientServices } from "../platform/client.ts";
import { openEntityMenu } from "../components/entityMenu.ts";
import { membership } from "../playlists/membership.ts";
import { pickPlaylist } from "../pages/actions.ts";
import { activeLineIndex, isInstrumental, markLines, ProgressClock } from "../playback/lyricsSync.ts";
import { analyzeQueue } from "../playlists/intelligence.ts";
import type { HistoryService } from "../history/service.ts";
import type { ConfigStore } from "../state/store.ts";
import type { LayoutEngine } from "../layout/engine.ts";
import { Button, confirmDialog, EmptyState, IconButton } from "../components/ui.ts";

const QUEUE_PAGE = 60;

export type CenterTab = "now" | "lyrics" | "queue";

export class PlaybackCenter {
  private scope = new Scope("playback-center");
  private root: HTMLElement | null = null;
  private bodyEl: HTMLElement | null = null;
  private tabBtns = new Map<CenterTab, HTMLButtonElement>();
  private activeTab: CenterTab;
  private nativeMode = false;
  private mounting = false;
  private sidebarObserver: MutationObserver | null = null;

  private clock = new ProgressClock();
  private lyricsTrackUri = "";
  private lyricsData: LyricsResult | null = null;
  private lyricEls: HTMLButtonElement[] = [];
  private manualScroll = false;
  private resumeBtn: HTMLButtonElement | null = null;
  private syncTimer: (() => void) | null = null;
  private lastActiveIdx = -2;
  /** Bumped by every render: an async result that finds a newer number is stale and dropped. */
  private seq = 0;
  private queueShown = QUEUE_PAGE;
  private queueList: HTMLElement | null = null;
  private npKey = "";
  private observedHost: HTMLElement | null = null;

  private platform: SpotifyPlatform;
  private store: ConfigStore;
  private history: HistoryService;
  private layout: LayoutEngine;
  private cb: { openCinematic: () => void; openShufflePreview: () => void };

  private video: VideoService | null = null;
  private client?: ClientServices;
  private videoOff: (() => void) | null = null;

  constructor(
    platform: SpotifyPlatform,
    store: ConfigStore,
    history: HistoryService,
    layout: LayoutEngine,
    cb: { openCinematic: () => void; openShufflePreview: () => void },
    video: VideoService | null = null,
    client?: ClientServices,
  ) {
    this.video = video;
    this.client = client;
    this.platform = platform;
    this.store = store;
    this.history = history;
    this.layout = layout;
    this.cb = cb;
    this.activeTab = store.get().centerDefaultTab;
  }

  init(): void {
    this.syncMount();
    if (this.video) this.scope.add(this.video.events.on("change", () => this.paintVideo()));
    this.scope.add(this.store.events.on("change", ({ keys }) => {
      if (keys.includes("centerEnabled")) this.syncMount();
      if (this.activeTab === "now" && keys.some((k) => k === "centerSections" || k === "centerNextCount" || k === "video")) { if (keys.includes("video")) this.npKey = ""; this.renderActive(); }
    }));
    this.scope.add(this.platform.events.on("song", (snap) => {
      this.lyricsTrackUri = "";
      this.lyricsData = null;
      this.queueShown = QUEUE_PAGE;
      this.clock.set(this.platform.progress(), !snap.isPaused);
      this.renderActive();
    }));
    this.scope.add(this.platform.events.on("playpause", (snap) => {
      this.clock.set(this.platform.progress(), !snap.isPaused);
      if (this.activeTab === "now" && !this.platform.snapshot().track) this.renderActive();
    }));
    this.scope.add(this.platform.events.on("state", () => { if (this.activeTab === "now") this.paintHeart(); }));
    this.scope.add(this.platform.events.on("progress", (ms) => {
      this.clock.set(ms, !this.platform.snapshot().isPaused);
      if (this.activeTab === "lyrics") this.tickLyrics();
    }));
    this.scope.add(this.platform.events.on("queue", () => {
      if (this.activeTab === "queue") this.paintQueue();
      else if (this.activeTab === "now") this.paintUpNext();
    }));

    // Watchdog: Spotify creates/destroys .Root__right-sidebar (and remounts it) at its own pace, so a bounded
    // startup retry left the panel missing "sometimes". A 1.5s identity check is cheap (no DOM scan unless detached).
    this.scope.interval(() => {
      if (!this.store.get().centerEnabled || this.mounting) return;
      const host = q("rightSidebar");
      if (host && (!this.root || !this.root.isConnected || this.root.parentNode !== host)) this.syncMount();
    }, 1500);
    this.scope.timeout(() => {
      if (this.root && !this.nativeMode) {
        this.platform.refreshQueue().catch(() => {});
        if (this.platform.snapshot().track) this.renderActive();
      }
    }, 800);
  }

  /** Rebuilds the panel with labels in the active language, keeping the open tab. */
  refreshLabels(): void {
    if (!this.root) return;
    this.unmount();
    this.syncMount();
  }

  openTab(tab?: CenterTab): void {
    if (tab) this.activeTab = tab;
    this.nativeMode = false;
    this.layout.setWide(false);
    if (this.store.get().rightCollapsed) this.store.update({ rightCollapsed: false });
    this.syncMount();
    this.root?.classList.remove("is-native-mode");
    if (this.bodyEl) this.bodyEl.style.display = "";
    this.updateTabButtons();
    this.renderActive();
  }

  private setCenterActiveAttr(active: boolean): void {
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-ob-center-active", active ? "true" : "false");
    }
  }

  private toggleNativeMode(force?: boolean): void {
    this.nativeMode = force !== undefined ? force : !this.nativeMode;
    this.root?.classList.toggle("is-native-mode", this.nativeMode);
    this.setCenterActiveAttr(!this.nativeMode && !!this.root?.isConnected);
    if (this.bodyEl) this.bodyEl.style.display = this.nativeMode ? "none" : "";
    if (this.nativeMode) {
      this.stopLyricsSync();
      if (this.activeTab === "queue") this.platform.clickNative("nativeQueueButton");
      else this.platform.clickNative("nativeNpvButton");
    } else {
      this.renderActive();
    }
    this.updateTabButtons();
  }

  private syncMount(): void {
    if (!this.store.get().centerEnabled) {
      this.unmount();
      return;
    }
    const host = q("rightSidebar");
    if (!host) {
      this.setCenterActiveAttr(false);
      return;
    }
    if (this.root?.isConnected && this.root.parentNode === host) {
      this.setCenterActiveAttr(!this.nativeMode);
      return;
    }
    if (this.mounting) return;
    this.mounting = true;
    try {
      this.root?.remove();
      this.npKey = "";
      this.queueList = null;
      this.tabBtns.clear();
      const mkTab = (id: CenterTab, ic: Parameters<typeof icon>[0], label: string) => {
        const b = h("button", { type: "button", role: "tab", class: "ob-center-tab", title: label, "aria-label": label, "aria-selected": "false", onClick: () => {
          this.nativeMode = false;
          this.activeTab = id;
          this.root?.classList.remove("is-native-mode");
          this.setCenterActiveAttr(true);
          if (this.bodyEl) this.bodyEl.style.display = "";
          this.updateTabButtons();
          this.renderActive();
        } }, icon(ic, { size: 20 }));
        this.tabBtns.set(id, b);
        return b;
      };

      const tabs = h("div", { class: "ob-center-tabs", role: "tablist" },
        mkTab("now", "album", t("center_tab_now")),
        mkTab("lyrics", "lyrics", t("center_tab_lyrics")),
        mkTab("queue", "queue", t("center_tab_queue")),
      );

      const actions = h("div", { class: "ob-center-head-actions" },
        IconButton("cinematic", t("center_open_cinematic"), () => this.cb.openCinematic(), { size: 16 }),
        IconButton("swap", t("layout_swap"), () => this.layout.swapSidebars(), { size: 16 }),
        IconButton("fullscreen", t("layout_right_expand"), () => this.layout.toggleMaximize("right"), { size: 16 }),
        IconButton("rightClose", t("layout_right_collapse"), () => this.layout.toggleRight(), { size: 16 }),
      );

      tabs.addEventListener("keydown", (e) => {
        const ids = [...this.tabBtns.keys()], step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const btn = this.tabBtns.get(ids[(ids.indexOf(this.activeTab) + step + ids.length) % ids.length]);
        btn?.focus();
        btn?.click();
      });

      const head = h("div", { class: "ob-center-head" }, tabs, actions);
      head.addEventListener("pointerdown", (e) => this.layout.startHeaderDockDrag("right", e));

      this.bodyEl = h("div", { class: "ob-center-body", role: "tabpanel" });
      this.root = h("aside", { class: `ob-center${this.nativeMode ? " is-native-mode" : ""}`, "aria-label": t("center_title") },
        head,
        this.bodyEl,
      );
      host.prepend(this.root);
      this.wireDrop(this.root);
      this.setCenterActiveAttr(!this.nativeMode);
      this.updateTabButtons();
      this.renderActive();

      // Narrow non-subtree observer ONLY on .Root__right-sidebar so if Spotify's React
      // remounts/wipes the sidebar children, Playback Center recovers automatically.
      if (this.observedHost !== host && typeof MutationObserver !== "undefined") {
        this.sidebarObserver?.disconnect(); // the old host is gone with Spotify's previous layout
        this.observedHost = host;
        this.sidebarObserver = this.scope.observe(host, { childList: true }, () => {
          if (!this.mounting && this.store.get().centerEnabled && (!this.root || !this.root.isConnected)) {
            this.syncMount();
          }
        });
      }
    } catch (err) {
      console.warn("[Obsidian] PlaybackCenter mount failed, restoring native panel", err);
      this.toggleNativeMode(true);
    } finally {
      this.mounting = false;
    }
  }

  /** Drop tracks / albums / playlists dragged from anywhere in Spotify onto the panel to append them to the queue. */
  private wireDrop(root: HTMLElement): void {
    const has = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].some((x) => x === "text/x-spotify-tracks" || x === "text/x-spotify-context");
    const clear = () => root.classList.remove("is-drop");
    root.setAttribute("data-drop-label", t("center_drop_queue"));
    root.addEventListener("dragover", (e) => {
      if (!has(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      root.classList.add("is-drop");
    });
    root.addEventListener("dragleave", (e) => { if (e.target === root || !root.contains(e.relatedTarget as Node)) clear(); });
    root.addEventListener("drop", async (e) => {
      if (!has(e)) return;
      e.preventDefault();
      clear();
      const dt = e.dataTransfer;
      const split = (v: string) => v.split(/[\s,]+/).filter((x) => /^spotify:(track|episode):[A-Za-z0-9]+$/.test(x));
      let uris = split(dt?.getData("text/x-spotify-tracks") ?? "");
      if (!uris.length) {
        const ctx = dt?.getData("text/x-spotify-context") ?? "";
        if (/^spotify:(album|playlist):/.test(ctx)) {
          const tracks = await this.platform.contextTracks(ctx);
          uris = (tracks ?? []).map((x) => x.uri).slice(0, 100);
        }
      }
      if (!uris.length) { this.platform.notify(t("center_drop_none"), true); return; }
      const ok = await this.platform.addToQueue(uris);
      this.platform.notify(ok ? t("center_drop_added", { n: uris.length }) : t("center_drop_failed"), !ok);
    });
  }

  private unmount(): void {
    this.npKey = "";
    this.queueList = null;
    this.seq++;
    this.stopLyricsSync();
    this.setCenterActiveAttr(false);
    this.root?.remove();
    this.root = null;
    this.bodyEl = null;
  }

  private updateTabButtons(): void {
    for (const [id, btn] of this.tabBtns) {
      const active = !this.nativeMode && id === this.activeTab;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
      btn.setAttribute("tabindex", id === this.activeTab ? "0" : "-1");
    }
  }

  renderActive(): void {
    if (!this.bodyEl || this.nativeMode) return;
    this.seq++;
    this.stopLyricsSync();
    if (this.activeTab !== "queue") this.queueList = null;
    if (this.activeTab !== "now") { this.npKey = ""; this.leaveVideo(); }
    try {
      if (this.activeTab === "now") this.renderNowPlaying(this.platform.snapshot());
      else if (this.activeTab === "lyrics") this.renderLyrics(this.platform.snapshot());
      else this.renderQueue();
    } catch (err) {
      console.warn("[Obsidian] PlaybackCenter render failed, restoring native panel", err);
      this.toggleNativeMode(true);
    }
  }

  private renderNowPlaying(snap: PlayerSnapshot): void {
    if (!this.bodyEl) return;
    const tr = snap.track, c = this.store.get();
    const key = JSON.stringify([tr?.uri, tr?.title, tr?.image, c.centerSections]);
    if (key === this.npKey && this.bodyEl.firstChild) { this.paintUpNext(); this.paintHeart(); return; } // same track: nothing to rebuild
    this.npKey = key;
    this.leaveVideo();
    clear(this.bodyEl);
    this.bodyEl.scrollTop = 0;
    if (!tr) {
      this.bodyEl.append(EmptyState("album", t("no_track_playing"), t("select_track_hint"), Button(t("center_native_fallback"), () => this.toggleNativeMode(true))));
      return;
    }
    this.bodyEl.append(...nowPlayingView({ platform: this.platform, sections: c.centerSections, openMenu: (e) => openEntityMenu({ platform: this.platform, store: this.store, client: this.client }, tr.uri, e, tr) }, tr));
    const art = this.video && this.bodyEl.querySelector<HTMLElement>(".ob-np-art");
    if (art && c.video.panel) this.videoOff = this.video!.offer("panel", art);
    this.paintVideo();
    this.paintUpNext();
    this.paintHeart();
  }

  /** The picture takes the cover's place while a video plays and no bigger surface has it. */
  private paintVideo(): void {
    const v = this.video?.get();
    this.bodyEl?.querySelector(".ob-np-art")?.classList.toggle("has-video", !!v?.playing && v.surface === "panel");
  }
  private leaveVideo(): void { const off = this.videoOff; this.videoOff = null; off?.(); }

  private paintHeart(): void {
    const b = this.bodyEl?.querySelector<HTMLButtonElement>(".ob-np-like"), heart = this.platform.snapshot().heart;
    if (!b) return;
    b.hidden = heart === null;
    b.classList.toggle("is-active", !!heart);
    b.setAttribute("aria-pressed", String(!!heart));
    b.setAttribute("aria-label", heart ? t("dock_favorite_remove") : t("dock_favorite_add"));
    setIcon(b.firstElementChild as SVGSVGElement, "favorite", !!heart);
  }

  private paintUpNext(): void {
    const slot = this.bodyEl?.querySelector(".ob-np-next");
    if (!slot) return;
    const m = this.platform.queue().model;
    const next = m.next ? [m.next, ...m.upcoming.filter((x) => (x.uid || x.uri) !== (m.next!.uid || m.next!.uri))].slice(0, this.store.get().centerNextCount) : [];
    morph(slot, next.length ? [
      h("header", { class: "ob-np-sec-head" }, h("h3", null, t("center_up_next")), h("button", { type: "button", class: "ob-np-more", onClick: () => this.openTab("queue") }, t("center_tab_queue"))),
      ...next.map((x, i) => this.renderQueueRow(x, false, -1, [], `next:${i}:${x.uid || x.uri}`)),
    ] : []);
  }

  private async renderLyrics(snap: PlayerSnapshot): Promise<void> {
    if (!this.bodyEl) return;
    clear(this.bodyEl);
    this.lyricEls = [];
    this.manualScroll = false;
    this.lastActiveIdx = -2;
    const tr = snap.track;
    if (!tr) {
      this.bodyEl.append(EmptyState("lyrics", t("no_track_playing")));
      return;
    }
    this.bodyEl.scrollTop = 0;
    this.bodyEl.append(EmptyState("lyrics", t("center_lyrics_loading")));

    const uri = tr.uri;
    const my = this.seq;
    const res = this.lyricsTrackUri === uri && this.lyricsData ? this.lyricsData : await this.platform.lyrics(uri, tr);
    if (!this.bodyEl || my !== this.seq) return;
    this.lyricsTrackUri = uri;
    this.lyricsData = res;
    clear(this.bodyEl);

    if (res.status !== "synced" && res.status !== "unsynced") {
      if (res.status === "none") return void this.bodyEl.append(EmptyState("lyrics", t("center_lyrics_none")));
      if (res.status === "error") return void this.bodyEl.append(EmptyState("error", t("center_lyrics_error"), undefined, Button(t("home.mod.lyricsRetry"), () => { this.lyricsData = null; this.renderActive(); }, { iconName: "refresh" })));
      return void this.bodyEl.append(EmptyState("lyrics", t("center_lyrics_unavailable")));
    }

    const header = h("div", { style: "display:flex;align-items:center;justify-content:space-between;gap:8px" },
      h("span", { class: "ob-badge" }, res.status === "unsynced" ? t("center_lyrics_unsynced") : t("spotify_data_badge")),
      Button(t("center_open_cinematic"), () => this.cb.openCinematic(), { variant: "ghost", iconName: "cinematic" }),
    );

    const list = h("div", { class: "ob-lyrics-list" });
    for (const line of res.lines) {
      const btn = h("button", { type: "button", class: "ob-lyric-line", onClick: () => {
        if (res.status === "synced") {
          this.platform.seek(line.startMs);
          this.manualScroll = false;
          if (this.resumeBtn) this.resumeBtn.style.display = "none";
        }
      } }, line.text.trim() || `♪ ${t("center_lyrics_instrumental")}`);
      this.lyricEls.push(btn);
      list.append(btn);
    }

    this.resumeBtn = Button(t("center_lyrics_resume"), () => {
      this.manualScroll = false;
      if (this.resumeBtn) this.resumeBtn.style.display = "none";
      this.lastActiveIdx = -2;
      this.tickLyrics();
    }, { variant: "primary", iconName: "refresh" });
    this.resumeBtn.classList.add("ob-lyrics-resume");
    this.resumeBtn.style.display = "none";

    // Any way of scrolling by hand (wheel, touch, scrollbar drag, keyboard) pauses following.
    const paused = () => {
      if (res.status !== "synced" || this.manualScroll) return;
      this.manualScroll = true;
      if (this.resumeBtn) this.resumeBtn.style.display = "";
    };
    list.addEventListener("wheel", paused, { passive: true });
    list.addEventListener("touchmove", paused, { passive: true });
    list.addEventListener("keydown", (e) => { if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", "Tab"].includes(e.key)) paused(); });

    this.bodyEl.append(header, list, this.resumeBtn);
    if (res.status === "synced") {
      this.tickLyrics();
      this.syncTimer = this.scope.interval(() => { if (!document.hidden) this.tickLyrics(); }, 250);
    }
  }

  private tickLyrics(): void {
    if (!this.lyricsData || this.lyricsData.status !== "synced" || !this.lyricEls.length) return;
    const ms = this.clock.get();
    const idx = activeLineIndex(this.lyricsData.lines, ms, this.store.get().cinematicOffsetMs);
    if (idx === this.lastActiveIdx) return;
    markLines(this.lyricEls, this.lastActiveIdx, idx, "is-active", "is-passed");
    this.lastActiveIdx = idx;
    if (!this.manualScroll && idx >= 0 && !isInstrumental(this.lyricsData.lines, idx, ms)) {
      // Scroll ONLY the lyrics container (scrollIntoView also scrolled ancestors => the whole page "jumped").
      const el = this.lyricEls[idx];
      const box = this.bodyEl;
      if (el && box) box.scrollTo({ top: el.offsetTop - box.offsetTop - box.clientHeight / 2 + el.clientHeight / 2, behavior: "smooth" });
    }
  }

  private stopLyricsSync(): void {
    this.syncTimer?.();
    this.syncTimer = null;
  }

  private async renderQueue(): Promise<void> {
    if (!this.bodyEl) return;
    if (!this.queueList) {
      this.queueList = h("div", { class: "ob-queue" });
      clear(this.bodyEl);
      this.bodyEl.scrollTop = 0;
      this.bodyEl.append(this.queueList);
      if (this.platform.queue().next.length) this.paintQueue(); // what Spotify already told us, before asking again
      else this.queueList.append(EmptyState("queue", t("loading")));
    }
    const my = this.seq;
    this.signals = await this.history.getSignals().catch(() => new Map());
    await this.platform.refreshQueue().catch(() => undefined);
    if (my === this.seq) this.paintQueue();
  }

  private signals: Awaited<ReturnType<HistoryService["getSignals"]>> = new Map();

  /** Updates the queue in place: rows are matched by item, so covers, scroll position, hover and focus survive. */
  private paintQueue(): void {
    if (!this.queueList || this.nativeMode || this.dragIdx >= 0) return;
    const qSnap = this.platform.queue();
    const signals = this.signals;
    const out: HTMLElement[] = [];
    const caps = this.platform.capabilities();
    const analysis = analyzeQueue(qSnap.next, signals, Date.now(), this.store.get().shuffleWeights.recentExclusionHours);
    const userQueued = qSnap.model.queued;
    const contextNext = [...qSnap.model.context, ...qSnap.model.autoplay];

    const summary = h("div", { class: "ob-queue-summary", "data-key": `summary:${caps.queueClear && userQueued.length > 0}` },
      h("div", { style: "display:flex;flex-wrap:wrap;gap:6px;align-items:center" },
        qSnap.next.length > 0 ? h("span", { class: "ob-badge" }, `${t("center_queue_duration")}: ${formatDuration(analysis.totalMs, locale())}`) : null,
        analysis.duplicates.length ? h("span", { class: "ob-badge is-warn" }, t("center_queue_duplicates_warn", { n: analysis.duplicates.length })) : null,
        analysis.recentlyPlayed.length ? h("span", { class: "ob-badge is-warn" }, t("center_queue_recent_warn", { n: analysis.recentlyPlayed.length })) : null,
      ),
      h("div", { style: "display:flex;gap:6px" },
        Button(t("center_queue_smart_btn"), () => this.cb.openShufflePreview(), { variant: "primary", iconName: "smartShuffle" }),
        caps.queueClear && userQueued.length > 0 ? IconButton("delete", t("center_queue_clear"), async () => {
          if (await confirmDialog(t("center_queue_clear"), t("center_queue_clear_confirm"), true)) {
            if (await this.platform.clearQueue()) this.platform.notify(t("center_queue_cleared"));
          }
        }, { size: 16 }) : null,
      ),
    );
    out.push(summary);

    if (qSnap.next.length === 0) {
      out.push(EmptyState(
        "queue",
        t("center_queue_empty"),
        !caps.queueRead ? t("center_queue_unsupported") : undefined,
        Button(t("center_native_fallback"), () => this.toggleNativeMode(true)),
      ));
      morph(this.queueList, out);
      return;
    }

    let room = this.queueShown;
    const seen = new Map<string, number>();
    const section = (id: string, title: string, list: Track[], editable: boolean) => {
      if (!list.length) return;
      out.push(h("div", { class: "ob-card-title", "data-key": id }, `${title} (${tp("tracks", list.length)})`));
      list.slice(0, Math.max(0, room)).forEach((tr, idx) => {
        const base = `${id}:${tr.uid || tr.uri}`, nth = (seen.get(base) ?? 0) + 1;
        seen.set(base, nth);
        // Editable rows act on their neighbours, so their position is part of what they are.
        out.push(this.renderQueueRow(tr, editable, editable ? idx : -1, editable ? list : [], `${base}#${nth}${editable ? `@${idx}/${list.length}` : ""}`));
      });
      room -= list.length;
    };
    section("queued", t("center_queue_user"), userQueued, true);
    section("context", t("center_queue_context"), contextNext, false);
    if (room < 0) out.push(Button(t("show_more"), () => { this.queueShown += QUEUE_PAGE; this.paintQueue(); }, { variant: "ghost" }));
    morph(this.queueList, out);
  }

  private dragIdx = -1;

  private renderQueueRow(tr: Track, editable: boolean, idx: number, list: Track[], key: string): HTMLElement {
    const caps = this.platform.capabilities();
    const actions = editable
      ? h("div", { class: "ob-queue-actions" },
          caps.queueReorder && idx > 0 ? IconButton("collapse", t("center_queue_move_up"), () => this.platform.moveInQueue(tr, list[idx - 1]), { size: 16 }) : null,
          caps.queueRemove ? IconButton("close", t("center_queue_remove"), () => this.platform.removeFromQueue([tr]), { size: 16 }) : null,
        )
      : null;
    const row = h("div", { class: `ob-queue-row${editable && caps.queueReorder ? " is-draggable" : ""}`, title: tr.title, "data-key": key, tabindex: "0", onContextmenu: ((e: MouseEvent) => { e.preventDefault(); openEntityMenu({ platform: this.platform, store: this.store, client: this.client }, tr.uri, e, tr); }) as unknown as EventListener },
      tr.image ? h("img", { src: tr.image, alt: "", loading: "lazy", draggable: "false" }) : h("img", { alt: "", draggable: "false" }),
      h("div", { class: "ob-queue-meta" },
        h("div", { class: "ob-queue-title" }, tr.title || t("unknown_track")),
        h("div", { class: "ob-queue-artist" }, artistLine(tr) || t("unknown_artist")),
      ),
      tr.durationMs ? h("span", { class: "ob-queue-dur" }, formatClock(tr.durationMs)) : null,
      /^spotify:(track|episode):/.test(tr.uri) ? membership(this.platform).button(tr.uri, "ob-queue-member", (el) => pickPlaylist(el, { platform: this.platform, store: this.store }, [tr.uri])) : null,
      actions,
    );
    if (editable && caps.queueReorder) {
      // Reorders the PLAYBACK queue only (PlayerAPI.reorderQueue); the underlying playlist is never touched.
      row.draggable = true;
      row.addEventListener("dragstart", (e) => {
        e.dataTransfer?.setData("text/plain", tr.uid ?? tr.uri);
        if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
        row.classList.add("is-dragging");
        this.dragIdx = idx;
      });
      row.addEventListener("dragend", () => {
        row.classList.remove("is-dragging");
        this.bodyEl?.querySelectorAll(".is-drop-before, .is-drop-after").forEach((el) => el.classList.remove("is-drop-before", "is-drop-after"));
        this.dragIdx = -1;
        this.paintQueue(); // apply changes that arrived during the drag
      });
      row.addEventListener("dragover", (e) => {
        if (this.dragIdx < 0 || this.dragIdx === idx) return;
        e.preventDefault();
        const r = row.getBoundingClientRect();
        const after = e.clientY > r.top + r.height / 2;
        row.classList.toggle("is-drop-after", after);
        row.classList.toggle("is-drop-before", !after);
      });
      row.addEventListener("dragleave", () => row.classList.remove("is-drop-before", "is-drop-after"));
      row.addEventListener("drop", (e) => {
        e.preventDefault();
        const from = this.dragIdx;
        const after = row.classList.contains("is-drop-after");
        row.classList.remove("is-drop-before", "is-drop-after");
        if (from < 0 || from === idx) return;
        const moving = list[from];
        const before = after ? (list[idx + 1] ?? null) : tr;
        if (!moving || before === moving) return;
        void this.platform.moveInQueue(moving, before);
      });
    }
    return row;
  }

  dispose(): void {
    this.leaveVideo();
    this.unmount();
    this.scope.dispose();
  }
}
