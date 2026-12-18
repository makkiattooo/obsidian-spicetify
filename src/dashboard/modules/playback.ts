/**
 * Playback Dashboard Modules (11):
 * now-playing, compact-now-playing, large-artwork, playback-controls, playback-progress,
 * queue, up-next, lyrics, connect-devices, sleep-timer, focus-session.
 */
import { h, safeImageUrl } from "../../core/dom.ts";
import { Scope } from "../../core/lifecycle.ts";
import { fmtClock, fmtDuration } from "../../core/format.ts";
import { icon } from "../../icons/index.ts";
import type { ModuleDefinition, ModuleRenderContext } from "../types.ts";

function emptyState(text: string): HTMLElement {
  return h("div", { className: "ob-mod-empty" }, text);
}

function playPauseBtn(ctx: ModuleRenderContext): HTMLButtonElement {
  const btn = h("button", {
    className: "ob-mod-btn ob-mod-btn-primary",
    type: "button",
    "aria-label": "Play or Pause",
    onClick: () => ctx.deps.platform.togglePlay(),
  });
  return btn;
}

export const PLAYBACK_MODULES: ModuleDefinition[] = [
  {
    type: "now-playing",
    category: "playback",
    name: "Now Playing",
    description: "Current track with artwork, artist, album, and quick controls.",
    icon: "play",
    defaultSize: { w: 5, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 6 },
    configSchema: [{ key: "showAlbum", label: "Show album", type: "boolean" }],
    defaultConfig: { showAlbum: true },
    dataDependencies: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:now-playing");
      const root = h("div", { className: "ob-mod-now" });
      ctx.container.replaceChildren(root);

      const draw = () => {
        const snap = ctx.deps.platform.snapshot();
        if (!snap.track) {
          root.replaceChildren(emptyState("Nothing playing right now"));
          return;
        }
        const artUrl = safeImageUrl(snap.track.image);
        const art = artUrl
          ? h("img", { className: "ob-mod-art", src: artUrl, alt: snap.track.title })
          : h("div", { className: "ob-mod-art ob-mod-art-ph" }, icon("album", { size: 28 }));

        const meta = h(
          "div",
          { className: "ob-mod-now-meta" },
          h("div", { className: "ob-mod-title ob-trunc" }, snap.track.title),
          h("div", { className: "ob-mod-sub ob-trunc" }, snap.track.artists.map((a) => a.name).join(", ")),
          ctx.instance.config.showAlbum !== false && snap.track.album
            ? h("div", { className: "ob-mod-muted ob-trunc" }, snap.track.album)
            : null,
        );

        const pp = playPauseBtn(ctx);
        pp.replaceChildren(icon(snap.isPaused ? "play" : "pause", { size: 16, fill: true }));

        const controls = h(
          "div",
          { className: "ob-mod-controls" },
          h("button", { className: "ob-mod-btn", type: "button", "aria-label": "Previous", onClick: () => ctx.deps.platform.prev() }, icon("prev", { size: 16 })),
          pp,
          h("button", { className: "ob-mod-btn", type: "button", "aria-label": "Next", onClick: () => ctx.deps.platform.next() }, icon("next", { size: 16 })),
          h("button", { className: "ob-mod-btn", type: "button", "aria-label": "Cinematic", onClick: () => ctx.deps.openCinematic() }, icon("cinematic", { size: 16 })),
        );

        root.replaceChildren(art, h("div", { className: "ob-mod-now-body" }, meta, controls));
      };

      draw();
      scope.add(ctx.deps.platform.events.on("song", draw));
      scope.add(ctx.deps.platform.events.on("playpause", draw));
      return () => scope.dispose();
    },
  },

  {
    type: "compact-now-playing",
    category: "playback",
    name: "Compact Now Playing",
    description: "Single-row compact track bar with play/pause and skip.",
    icon: "dock",
    defaultSize: { w: 4, h: 1 },
    minSize: { w: 3, h: 1 },
    maxSize: { w: 12, h: 2 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:compact-now");
      const root = h("div", { className: "ob-mod-compact-now" });
      ctx.container.replaceChildren(root);

      const draw = () => {
        const snap = ctx.deps.platform.snapshot();
        if (!snap.track) {
          root.replaceChildren(emptyState("No active track"));
          return;
        }
        const artUrl = safeImageUrl(snap.track.image);
        const pp = playPauseBtn(ctx);
        pp.replaceChildren(icon(snap.isPaused ? "play" : "pause", { size: 16, fill: true }));
        root.replaceChildren(
          artUrl ? h("img", { className: "ob-mod-art-sm", src: artUrl, alt: "" }) : icon("album", { size: 20 }),
          h(
            "div",
            { className: "ob-mod-compact-meta" },
            h("span", { className: "ob-mod-title ob-trunc" }, snap.track.title),
            h("span", { className: "ob-mod-sub ob-trunc" }, snap.track.artists.map((a) => a.name).join(", ")),
          ),
          pp,
          h("button", { className: "ob-mod-btn", type: "button", "aria-label": "Next", onClick: () => ctx.deps.platform.next() }, icon("next", { size: 16 })),
        );
      };

      draw();
      scope.add(ctx.deps.platform.events.on("song", draw));
      scope.add(ctx.deps.platform.events.on("playpause", draw));
      return () => scope.dispose();
    },
  },

  {
    type: "large-artwork",
    category: "playback",
    name: "Large Artwork",
    description: "Full-bleed album cover for the currently playing track.",
    icon: "album",
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 2, h: 2 },
    maxSize: { w: 8, h: 8 },
    configSchema: [{ key: "showCaption", label: "Show title caption", type: "boolean" }],
    defaultConfig: { showCaption: true },
    dataDependencies: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:large-art");
      const root = h("div", { className: "ob-mod-large-art" });
      ctx.container.replaceChildren(root);

      const draw = () => {
        const snap = ctx.deps.platform.snapshot();
        const url = safeImageUrl(snap.track?.image);
        if (!url) {
          root.replaceChildren(emptyState("No artwork"));
          return;
        }
        const nodes: (HTMLElement | string)[] = [h("img", { className: "ob-mod-large-art-img", src: url, alt: snap.track?.title ?? "" })];
        if (ctx.instance.config.showCaption !== false && snap.track) {
          nodes.push(h("div", { className: "ob-mod-large-art-cap ob-trunc" }, `${snap.track.title} — ${snap.track.artists.map((a) => a.name).join(", ")}`));
        }
        root.replaceChildren(...nodes);
      };

      draw();
      scope.add(ctx.deps.platform.events.on("song", draw));
      return () => scope.dispose();
    },
  },

  {
    type: "playback-controls",
    category: "playback",
    name: "Playback Controls",
    description: "Transport controls: shuffle, previous, play/pause, next, repeat.",
    icon: "audio",
    defaultSize: { w: 4, h: 1 },
    minSize: { w: 3, h: 1 },
    maxSize: { w: 8, h: 2 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:controls");
      const root = h("div", { className: "ob-mod-controls ob-mod-controls-center" });
      ctx.container.replaceChildren(root);

      const draw = () => {
        const snap = ctx.deps.platform.snapshot();
        const pp = playPauseBtn(ctx);
        pp.replaceChildren(icon(snap.isPaused ? "play" : "pause", { size: 16, fill: true }));
        root.replaceChildren(
          h("button", { className: `ob-mod-btn${snap.shuffle ? " is-active" : ""}`, type: "button", "aria-label": "Shuffle", onClick: () => ctx.deps.platform.toggleShuffle() }, icon("shuffle", { size: 16 })),
          h("button", { className: "ob-mod-btn", type: "button", "aria-label": "Previous", onClick: () => ctx.deps.platform.prev() }, icon("prev", { size: 16 })),
          pp,
          h("button", { className: "ob-mod-btn", type: "button", "aria-label": "Next", onClick: () => ctx.deps.platform.next() }, icon("next", { size: 16 })),
          h("button", { className: `ob-mod-btn${snap.repeat > 0 ? " is-active" : ""}`, type: "button", "aria-label": "Repeat", onClick: () => ctx.deps.platform.cycleRepeat() }, icon(snap.repeat === 2 ? "repeatOne" : "repeat", { size: 16 })),
        );
      };

      draw();
      scope.add(ctx.deps.platform.events.on("song", draw));
      scope.add(ctx.deps.platform.events.on("playpause", draw));
      return () => scope.dispose();
    },
  },

  {
    type: "playback-progress",
    category: "playback",
    name: "Playback Progress",
    description: "Interactive seek bar with elapsed and total track time.",
    icon: "clock",
    defaultSize: { w: 6, h: 1 },
    minSize: { w: 3, h: 1 },
    maxSize: { w: 12, h: 2 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: ["playback"],
    render(ctx) {
      const scope = new Scope("mod:progress");
      const elCur = h("span", { className: "ob-mod-time" }, "0:00");
      const elDur = h("span", { className: "ob-mod-time" }, "0:00");
      const fill = h("div", { className: "ob-mod-prog-fill" });
      const bar = h(
        "div",
        {
          className: "ob-mod-prog-bar",
          onClick: (e: Event) => {
            const rect = bar.getBoundingClientRect();
            const dur = ctx.deps.platform.duration();
            if (rect.width > 0 && dur > 0) {
              const ratio = Math.max(0, Math.min(1, ((e as MouseEvent).clientX - rect.left) / rect.width));
              ctx.deps.platform.seek(Math.round(ratio * dur));
            }
          },
        },
        fill,
      );
      const root = h("div", { className: "ob-mod-prog-wrap" }, elCur, bar, elDur);
      ctx.container.replaceChildren(root);

      const update = (ms?: number) => {
        const pos = ms ?? ctx.deps.platform.progress();
        const dur = ctx.deps.platform.duration();
        elCur.textContent = fmtClock(pos);
        elDur.textContent = fmtClock(dur);
        fill.style.width = dur > 0 ? `${Math.min(100, (pos / dur) * 100)}%` : "0%";
      };

      update();
      scope.add(ctx.deps.platform.events.on("progress", update));
      scope.add(ctx.deps.platform.events.on("song", () => update()));
      return () => scope.dispose();
    },
  },

  {
    type: "queue",
    category: "playback",
    name: "Queue",
    description: "Upcoming tracks in your Spotify playback queue.",
    icon: "queue",
    defaultSize: { w: 6, h: 4 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 8 },
    configSchema: [{ key: "limit", label: "Tracks to show", type: "number", min: 3, max: 30, step: 1 }],
    defaultConfig: { limit: 8 },
    dataDependencies: ["queue"],
    render(ctx) {
      const scope = new Scope("mod:queue");
      const list = h("div", { className: "ob-mod-list" });
      ctx.container.replaceChildren(list);

      const draw = () => {
        const q = ctx.deps.platform.queue();
        const limit = Number(ctx.instance.config.limit) || 8;
        const items = q.next.slice(0, limit);
        if (!items.length) {
          list.replaceChildren(emptyState("Queue is empty"));
          return;
        }
        list.replaceChildren(
          ...items.map((tr, i) =>
            h(
              "button",
              {
                className: "ob-mod-row",
                type: "button",
                onClick: () => ctx.deps.platform.play(tr.uri),
              },
              h("span", { className: "ob-mod-idx" }, String(i + 1)),
              h(
                "div",
                { className: "ob-mod-row-meta" },
                h("div", { className: "ob-mod-row-title ob-trunc" }, tr.title),
                h("div", { className: "ob-mod-row-sub ob-trunc" }, tr.artists.map((a) => a.name).join(", ")),
              ),
              h("span", { className: "ob-mod-muted" }, fmtClock(tr.durationMs)),
            ),
          ),
        );
      };

      draw();
      scope.add(ctx.deps.platform.events.on("queue", draw));
      scope.add(ctx.deps.platform.events.on("song", draw));
      return () => scope.dispose();
    },
  },

  {
    type: "up-next",
    category: "playback",
    name: "Up Next",
    description: "Compact preview of the immediate next track.",
    icon: "next",
    defaultSize: { w: 4, h: 2 },
    minSize: { w: 3, h: 1 },
    maxSize: { w: 8, h: 3 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: ["queue"],
    render(ctx) {
      const scope = new Scope("mod:up-next");
      const root = h("div", { className: "ob-mod-upnext" });
      ctx.container.replaceChildren(root);

      const draw = () => {
        const next = ctx.deps.platform.queue().model.next;
        if (!next) {
          root.replaceChildren(emptyState("No upcoming track"));
          return;
        }
        const artUrl = safeImageUrl(next.image);
        root.replaceChildren(
          artUrl ? h("img", { className: "ob-mod-art-sm", src: artUrl, alt: "" }) : icon("queue", { size: 20 }),
          h(
            "div",
            { className: "ob-mod-row-meta" },
            h("div", { className: "ob-mod-row-title ob-trunc" }, next.title),
            h("div", { className: "ob-mod-row-sub ob-trunc" }, next.artists.map((a) => a.name).join(", ")),
          ),
          h("button", { className: "ob-mod-btn", type: "button", onClick: () => ctx.deps.platform.next() }, icon("play", { size: 16, fill: true })),
        );
      };

      draw();
      scope.add(ctx.deps.platform.events.on("queue", draw));
      scope.add(ctx.deps.platform.events.on("song", draw));
      return () => scope.dispose();
    },
  },

  {
    type: "lyrics",
    category: "playback",
    name: "Lyrics",
    description: "Live synced or unsynced lyrics for the current track.",
    icon: "lyrics",
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    maxSize: { w: 8, h: 8 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: ["playback", "lyrics"],
    render(ctx) {
      const scope = new Scope("mod:lyrics");
      const root = h("div", { className: "ob-mod-lyrics" });
      ctx.container.replaceChildren(root);
      let reqId = 0;

      const load = async () => {
        const myId = ++reqId;
        const snap = ctx.deps.platform.snapshot();
        if (!snap.track) {
          root.replaceChildren(emptyState("Play a track to view lyrics"));
          return;
        }
        root.replaceChildren(emptyState("Loading lyrics…"));
        const res = await ctx.deps.platform.lyrics(snap.track.id);
        if (myId !== reqId) return;
        if (res.status !== "synced" && res.status !== "unsynced") {
          root.replaceChildren(emptyState("Lyrics unavailable for this track"));
          return;
        }
        root.replaceChildren(...res.lines.slice(0, 60).map((l) => h("div", { className: "ob-mod-lyric-line" }, l.text || "♪")));
      };

      void load();
      scope.add(ctx.deps.platform.events.on("song", () => void load()));
      return () => {
        reqId++;
        scope.dispose();
      };
    },
  },

  {
    type: "connect-devices",
    category: "playback",
    name: "Spotify Connect",
    description: "View and switch active Spotify Connect playback devices.",
    icon: "connect",
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 6, h: 6 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: ["connect"],
    render(ctx) {
      const scope = new Scope("mod:connect");
      const root = h("div", { className: "ob-mod-list" });
      ctx.container.replaceChildren(root);

      const load = async () => {
        const devices = await ctx.deps.platform.connectDevices();
        if (!devices.length) {
          root.replaceChildren(emptyState("No Connect devices available"));
          return;
        }
        root.replaceChildren(
          ...devices.map((d) =>
            h(
              "button",
              {
                className: `ob-mod-row${d.active ? " is-active" : ""}`,
                type: "button",
                onClick: async () => {
                  await ctx.deps.platform.transferDevice(d.id);
                  ctx.deps.history.tracker.deviceChanged(Date.now());
                  void load();
                },
              },
              icon("connect", { size: 16 }),
              h("div", { className: "ob-mod-row-meta" }, h("div", { className: "ob-mod-row-title ob-trunc" }, d.name), h("div", { className: "ob-mod-row-sub" }, d.type)),
              d.active ? h("span", { className: "ob-mod-badge" }, "Active") : null,
            ),
          ),
        );
      };

      void load();
      scope.interval(() => void load(), 15_000);
      return () => scope.dispose();
    },
  },

  {
    type: "sleep-timer",
    category: "playback",
    name: "Sleep Timer",
    description: "Start or cancel a countdown to pause playback automatically.",
    icon: "timer",
    defaultSize: { w: 4, h: 2 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 6, h: 4 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: ["clock"],
    render(ctx) {
      const scope = new Scope("mod:sleep");
      const root = h("div", { className: "ob-mod-sleep" });
      ctx.container.replaceChildren(root);

      const draw = () => {
        const rem = ctx.deps.timer.remainingMs();
        const active = rem > 0;
        root.replaceChildren(
          h("div", { className: "ob-mod-kpi-val" }, active ? fmtDuration(rem) : "Off"),
          h(
            "div",
            { className: "ob-mod-chips" },
            ...[15, 30, 45, 60].map((min) =>
              h("button", { className: "ob-mod-chip", type: "button", onClick: () => { ctx.deps.timer.startMinutes(min); draw(); } }, `${min}m`),
            ),
            active ? h("button", { className: "ob-mod-chip is-danger", type: "button", onClick: () => { ctx.deps.timer.cancel(); draw(); } }, "Cancel") : null,
          ),
        );
      };

      draw();
      scope.interval(draw, 1000);
      return () => scope.dispose();
    },
  },

  {
    type: "focus-session",
    category: "playback",
    name: "Focus Session",
    description: "Toggle Obsidian Focus Mode and track focus intervals.",
    icon: "focus",
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 6, h: 4 },
    configSchema: [],
    defaultConfig: {},
    dataDependencies: ["clock"],
    render(ctx) {
      const scope = new Scope("mod:focus");
      const root = h("div", { className: "ob-mod-focus" });
      ctx.container.replaceChildren(root);

      const draw = () => {
        const active = ctx.deps.focus.isActive;
        const cfg = ctx.deps.store.get();
        root.replaceChildren(
          h("div", { className: "ob-mod-kpi-val" }, active ? "Active" : "Ready"),
          h("div", { className: "ob-mod-muted" }, `${cfg.focusLength}m focus / ${cfg.focusBreak}m break`),
          h(
            "button",
            {
              className: `ob-mod-btn${active ? " ob-mod-btn-primary" : ""}`,
              type: "button",
              onClick: () => {
                ctx.deps.focus.toggle();
                draw();
              },
            },
            active ? "End Focus" : "Start Focus",
          ),
        );
      };

      draw();
      scope.interval(draw, 2000);
      return () => scope.dispose();
    },
  },
];
