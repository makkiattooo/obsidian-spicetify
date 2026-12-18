import { ICON_PATHS } from "./generated.ts";
import type { IconName } from "./map.ts";

const NS = "http://www.w3.org/2000/svg";

/**
 * Creates an icon via createElementNS (no innerHTML). `fill` selects the
 * FILL 1 variant for active/selected states.
 */
export function icon(name: IconName, opts: { size?: 16 | 20 | 24 | 28 | 32 | 40; fill?: boolean; label?: string } = {}): SVGSVGElement {
  const size = opts.size ?? 24;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 -960 960 960");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("class", "ob-icon");
  svg.setAttribute("data-icon", name);
  if (opts.label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", opts.label);
  } else svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(NS, "path");
  path.setAttribute("fill", "currentColor");
  svg.append(path);
  setIconPath(svg, name, !!opts.fill);
  return svg;
}

/** Swap glyph in place (e.g. play ⇄ pause) without recreating nodes. */
export function setIcon(svg: SVGSVGElement, name: IconName, fill = false): void {
  const key = `${name}:${fill ? 1 : 0}`;
  if (svg.getAttribute("data-key") === key) return;
  svg.setAttribute("data-icon", name);
  setIconPath(svg, name, fill);
}

function setIconPath(svg: SVGSVGElement, name: IconName, fill: boolean): void {
  const entry = ICON_PATHS[name];
  const d = entry ? (fill ? entry[1] : entry[0]) : "";
  svg.setAttribute("data-key", `${name}:${fill ? 1 : 0}`);
  const p = svg.firstElementChild as SVGPathElement;
  p.setAttribute("d", d);
}

/** SVG markup string for Spicetify APIs that only accept strings (Topbar.Button). */
export function iconMarkup(name: IconName, fill = false): string {
  const entry = ICON_PATHS[name];
  const d = entry ? (fill ? entry[1] : entry[0]) : "";
  return `<svg viewBox="0 -960 960 960" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;
}
