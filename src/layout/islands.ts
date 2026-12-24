/**
 * Joining the main surfaces ("islands"). The corners, borders and gaps of the library, main view, right panel, player and top bar follow
 * from which of them are joined, so a shared edge is one line and the outside keeps the chosen radius. Pure.
 */
import type { IslandsCfg } from "../state/studio.ts";

export interface IslandInput { islands: IslandsCfg; radius: number; gap: number; swap: boolean; left: boolean; right: boolean; full: "none" | "left" | "right" | "both"; dockAt: "bottom" | "top"; dockFlat: boolean; dockRadius: number }
/** Gap in px on each side of the main view, below the panels, above them, and to the window edge. */
export const islandGaps = (i: IslandsCfg, gap: number) => ({ left: i.left ? 0 : gap, right: i.right ? 0 : gap, dock: i.dock ? 0 : gap, top: i.top ? 0 : 8, outer: i.outer < 0 ? gap : i.outer });

export function islandVars(x: IslandInput): Record<string, string> {
  const { islands: i, radius: R, swap } = x, g = islandGaps(i, x.gap);
  // physical columns: a | main | z
  const aOn = swap ? x.right : x.left, zOn = swap ? x.left : x.right;
  const ja = aOn && (swap ? i.right : i.left), jz = zOn && (swap ? i.left : i.right);
  const fullL = x.full === "both" || x.full === "left", fullR = x.full === "both" || x.full === "right";
  const fa = swap ? fullR : fullL, fz = swap ? fullL : fullR;
  const dock = i.dock && !x.dockFlat, dTop = dock && x.dockAt === "top", dBot = dock && x.dockAt === "bottom", top = i.top && x.dockAt !== "top" || dTop;
  const corners = (tl: boolean, tr: boolean, br: boolean, bl: boolean, r = R) => [tl, tr, br, bl].map((j) => (j ? "0px" : `${r}px`)).join(" ");
  // the seam belongs to the main view (sides) and to whatever is below (top and player)
  const w = `${i.border}px`, seam = i.seam ? "1px" : "0px";
  const box = (t: string, r: string, b: string, l: string) => `${t} ${r} ${b} ${l}`;
  const color = (t: boolean, r: boolean, b: boolean, l: boolean) => [t, r, b, l].map((s) => (s ? "var(--ob-border-strong)" : "var(--ob-border)")).join(" ");
  const topEdge = top ? seam : w;
  const a = { r: corners(top, ja || top, ja || (dBot && !fa), dBot && !fa), w: box(topEdge, ja ? "0px" : w, dBot && !fa ? "0px" : w, w), c: color(top, false, false, false) };
  const z = { r: corners(jz || top, top, dBot && !fz, jz || (dBot && !fz)), w: box(topEdge, w, dBot && !fz ? "0px" : w, jz ? "0px" : w), c: color(top, false, false, false) };
  const m = { r: corners(ja || top, jz || top, jz || dBot, ja || dBot), w: box(topEdge, jz ? seam : w, dBot ? "0px" : w, ja ? seam : w), c: color(top, jz, false, ja) };
  const l = swap ? z : a, r = swap ? a : z;
  const out: Record<string, string> = {
    "--isl-l-r": l.r, "--isl-l-w": l.w, "--isl-l-c": l.c, "--isl-m-r": m.r, "--isl-m-w": m.w, "--isl-m-c": m.c, "--isl-r-r": r.r, "--isl-r-w": r.w, "--isl-r-c": r.c,
    "--isl-outer": `${g.outer}px`, "--isl-dock": `${g.dock}px`, "--isl-top": `${g.top}px`,
    "--isl-shadow": ["none", "var(--ob-shadow-sm)", "var(--ob-shadow-md)", "var(--ob-shadow-lg)"][i.shadow] ?? "none", "--isl-back": i.back || "var(--ob-bg)",
    "--isl-t-r": corners(false, false, true, true), "--isl-t-w": box(w, w, "0px", w),
  };
  if (dock) { out["--isl-d-r"] = dTop ? corners(!i.top ? false : true, !i.top ? false : true, true, true, x.dockRadius) : corners(true, true, false, false, x.dockRadius); out["--isl-d-w"] = dTop ? box(i.top ? seam : w, w, "0px", w) : box(seam, w, w, w); out["--isl-d-c"] = color(true, false, false, false); }
  return out;
}
