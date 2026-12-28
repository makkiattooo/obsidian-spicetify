/** The way into Radar: a button on an artist page. Creating it loads nothing. */
import { h } from "../core/dom.ts";
import { icon } from "../icons/index.ts";
import { t } from "../i18n/index.ts";
import { q } from "../platform/selectors.ts";
import type { SpotifyPlatform } from "../platform/spotify.ts";

export function radarButton(platform: SpotifyPlatform, uri: string): HTMLButtonElement {
  return h("button", { type: "button", class: "ob-btn obr-entry", "aria-label": `Radar Beta: ${t("radar.entryHint")}`, title: t("radar.entryHint"), onClick: () => platform.navigate(`/artist/${uri.split(":")[2]}?radar=overview`) },
    icon("radar", { size: 16 }), "Radar", h("span", { class: "obr-badge is-accent" }, "Beta"));
}

/**
 * On Spotify's own artist page the action bar appears late and is redrawn at will. One observer on the main view, only while
 * that page is open, keeps one button in it. Returns the cleanup.
 */
export function watchNativeArtist(platform: SpotifyPlatform, uri: string): () => void {
  const button = radarButton(platform, uri);
  button.classList.add("is-native");
  let queued = 0;
  const place = () => { queued = 0; const bar = q("artistActions"); if (bar && button.parentElement !== bar) bar.append(button); };
  const mo = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => { if (!queued && !button.isConnected) queued = setTimeout(place, 150) as unknown as number; });
  mo?.observe(q("mainView") ?? document.body, { childList: true, subtree: true });
  place();
  return () => { mo?.disconnect(); clearTimeout(queued); button.remove(); };
}
