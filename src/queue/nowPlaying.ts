/** "Now playing" view of the right panel. Every part is optional and ordered by the user; details arrive later and never move the rest. */
import { h } from "../core/dom.ts";
import { formatDuration } from "../core/format.ts";
import { icon } from "../icons/index.ts";
import { locale, t, tp } from "../i18n/index.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";
import type { Track } from "../platform/track.ts";
import type { PanelSection, PanelSectionId } from "../state/config.ts";

interface Deps { platform: SpotifyPlatform; sections: PanelSection[]; openMenu: (e: MouseEvent) => void }

export function nowPlayingView({ platform, sections, openMenu }: Deps, tr: Track): HTMLElement[] {
  const go = (uri: string) => { const p = platform.uriToPath(uri); if (p) platform.navigate(p); };
  const compact = new Intl.NumberFormat(locale(), { notation: "compact", maximumFractionDigits: 1 });
  const artists = tr.artists.filter((a) => a.uri);
  const link = (cls: string, text: string, uri: string) => (uri ? h("button", { type: "button", class: cls, onClick: () => go(uri) }, text) : h("span", { class: cls }, text));

  const make: Record<PanelSectionId, () => HTMLElement | null> = {
    artwork: () => h("div", { class: "ob-np-art" }, tr.image ? h("img", { src: tr.image, alt: tr.album || tr.title, decoding: "async" }) : icon("album", { size: 40 })),
    title: () => h("div", { class: "ob-np-head" },
      h("div", { class: "ob-np-head-text" },
        h("h2", { class: "ob-np-title" }, tr.title || t("unknown_track")),
        h("p", { class: "ob-np-by" }, ...(tr.artists.length ? tr.artists.flatMap((a, i) => [i ? ", " : null, link("ob-np-by-link", a.name, a.uri)]) : [t("unknown_artist")]))),
      h("button", { type: "button", class: "ob-icon-btn ob-np-like", hidden: true, onClick: () => platform.toggleHeart() }, icon("favorite", { size: 20 })),
      h("button", { type: "button", class: "ob-icon-btn", title: t("dock_overflow"), "aria-label": t("dock_overflow"), onClick: (openMenu as unknown) as EventListener }, icon("more", { size: 20 }))),
    artist: () => (artists.length ? h("section", { class: "ob-np-sec" }, h("h3", null, t(artists.length > 1 ? "panel.artists" : "center_artist")), ...artists.slice(0, 6).map((a) => {
      const face = h("span", { class: "ob-np-face" }, icon("artist", { size: 20 }));
      const facts = h("small", null, "");
      platform.artistImage(a.uri).then((src) => { if (src) face.replaceChildren(h("img", { src, alt: "" })); }).catch(() => {});
      // more than three artists: names only, one request per artist would not be worth the line
      if (artists.length <= 3) platform.artistInfo(a.uri).then((i) => { if (i && i.monthlyListeners !== null) facts.textContent = t("center_monthly", { n: compact.format(i.monthlyListeners) }); }).catch(() => {});
      return h("button", { type: "button", class: "ob-np-link", onClick: () => go(a.uri) }, face, h("span", { class: "ob-np-link-text" }, h("strong", null, a.name), facts));
    })) : null),
    album: () => {
      if (!tr.album) return null;
      const facts = h("small", null, "");
      if (tr.albumUri) platform.albumInfo(tr.albumUri).then((i) => {
        if (!i) return;
        const type = ({ ALBUM: t("album_type_album"), SINGLE: t("album_type_single"), EP: "EP", COMPILATION: t("album_type_compilation") } as Record<string, string>)[i.type] ?? "";
        facts.textContent = [i.year ? String(i.year) : "", type, i.tracks ? tp("tracks", i.tracks) : "", i.durationMs ? formatDuration(i.durationMs, locale()) : ""].filter(Boolean).join(" · ");
      }).catch(() => {});
      return h("section", { class: "ob-np-sec" }, h("h3", null, t("center_album")), h("button", { type: "button", class: "ob-np-link is-text", disabled: !tr.albumUri, onClick: () => go(tr.albumUri) }, h("span", { class: "ob-np-link-text" }, h("strong", null, tr.album), facts)));
    },
    next: () => h("section", { class: "ob-np-sec ob-np-next" }),
    bio: () => {
      const sec = h("section", { class: "ob-np-sec", hidden: true });
      const a = artists[0];
      if (a) platform.artistInfo(a.uri).then((i) => {
        if (!i?.bio) return;
        const text = h("p", { class: "ob-np-bio" }, i.bio);
        const more = h("button", { type: "button", class: "ob-np-more", "aria-expanded": "false", onClick: () => {
          const open = text.classList.toggle("is-open");
          more.textContent = t(open ? "center_bio_less" : "center_bio_more");
          more.setAttribute("aria-expanded", String(open));
        } }, t("center_bio_more"));
        sec.append(h("h3", null, t("panel.about", { name: a.name })), text, i.bio.length > 220 ? more : "");
        sec.hidden = false;
      }).catch(() => {});
      return sec;
    },
  };
  return sections.filter((s) => s.on).map((s) => make[s.id]()).filter((el): el is HTMLElement => el !== null);
}
