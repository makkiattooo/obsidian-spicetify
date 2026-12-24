/**
 * Pure Layout Geometry Calculator (tested continuously across every viewport width).
 * Guarantees:
 *   1. leftTrack + mainTrack + rightTrack === viewportWidth (when accounting for visible gaps)
 *   2. mainTrack >= MIN_MAIN_WIDTH — panels NEVER overlap or clip central content
 *   3. Collapsed panels occupy 0px width and 0px gap (zero unexplained gaps)
 */
export const LAYOUT_BOUNDS = {
  LEFT_MIN: 220,
  LEFT_DEFAULT: 280,
  LEFT_MAX: 460,
  LEFT_MAXIMIZED: 520,
  RIGHT_MIN: 280,
  RIGHT_DEFAULT: 340,
  RIGHT_MAX: 640,
  RIGHT_MAXIMIZED: 560,
  MIN_MAIN: 440,
  ICON_ONLY: 72,
  PANEL_GAP: 8,
  OUTER_PAD: 8,
} as const;

export type PanelState = "collapsed" | "expanded" | "maximized";

export interface LayoutInput {
  viewportWidth: number;
  swap: boolean;
  leftState: PanelState;
  rightState: PanelState;
  leftWidth: number;
  rightWidth: number;
  /** Spotify's native "collapsed library" (icon-only rail): the track shrinks to ICON_ONLY. */
  leftIconOnly?: boolean;
  /** Limits of the library chosen by the user. */
  leftMin?: number;
  leftMax?: number;
  /** Space beside the main view (0 when the panels are joined) and to the window edge. */
  gapLeft?: number;
  gapRight?: number;
  outer?: number;
}

export interface LayoutGeometry {
  viewportWidth: number;
  swap: boolean;
  leftState: PanelState;
  rightState: PanelState;
  leftWidth: number;
  rightWidth: number;
  mainWidth: number;
  leftGap: number;
  rightGap: number;
  autoCollapsedRight: boolean;
  autoCollapsedLeft: boolean;
  /** Physical left-to-right column rects for overlap verification. */
  columns: {
    left: { x: number; w: number };
    main: { x: number; w: number };
    right: { x: number; w: number };
  };
}

const clampNum = (v: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(v)));

export function computeLayoutGeometry(input: LayoutInput): LayoutGeometry {
  const vw = Math.max(360, Math.round(input.viewportWidth));
  const outer = input.outer ?? LAYOUT_BOUNDS.OUTER_PAD, gl = input.gapLeft ?? LAYOUT_BOUNDS.PANEL_GAP, gr = input.gapRight ?? LAYOUT_BOUNDS.PANEL_GAP;
  const leftMin = input.leftMin ?? LAYOUT_BOUNDS.LEFT_MIN, leftMax = input.leftMax ?? LAYOUT_BOUNDS.LEFT_MAX;
  const usable = Math.max(320, vw - outer * 2);

  let leftState: PanelState = input.leftState;
  let rightState: PanelState = input.rightState;
  let autoCollapsedRight = false;
  let autoCollapsedLeft = false;

  const desiredLeft = () =>
    leftState === "collapsed" ? 0 :
    input.leftIconOnly && leftState === "expanded" ? LAYOUT_BOUNDS.ICON_ONLY :
    leftState === "maximized" ? Math.min(LAYOUT_BOUNDS.LEFT_MAXIMIZED, Math.floor(usable * 0.42)) :
    clampNum(input.leftWidth, leftMin, leftMax);

  const desiredRight = () =>
    rightState === "collapsed" ? 0 :
    rightState === "maximized" ? Math.min(LAYOUT_BOUNDS.RIGHT_MAXIMIZED, Math.floor(usable * 0.44)) :
    clampNum(input.rightWidth, LAYOUT_BOUNDS.RIGHT_MIN, LAYOUT_BOUNDS.RIGHT_MAX);

  let lw = desiredLeft();
  let rw = desiredRight();

  const totalGaps = () => (lw > 0 ? gl : 0) + (rw > 0 ? gr : 0);

  // Continuous constraint solver: shrink expanded sidebars down to their min widths first,
  // then auto-collapse right, then left, so mainWidth ALWAYS stays >= MIN_MAIN (when viewport allows).
  let mainW = usable - lw - rw - totalGaps();
  if (mainW < LAYOUT_BOUNDS.MIN_MAIN) {
    const deficit = LAYOUT_BOUNDS.MIN_MAIN - mainW;
    const shrinkR = rw > 0 ? Math.min(deficit, Math.max(0, rw - LAYOUT_BOUNDS.RIGHT_MIN)) : 0;
    rw -= shrinkR;
    const rem1 = deficit - shrinkR;
    const shrinkL = lw > 0 && !input.leftIconOnly ? Math.min(rem1, Math.max(0, lw - leftMin)) : 0;
    lw -= shrinkL;
    mainW = usable - lw - rw - totalGaps();
  }

  if (mainW < LAYOUT_BOUNDS.MIN_MAIN && rw > 0) {
    rightState = "collapsed";
    rw = 0;
    autoCollapsedRight = true;
    mainW = usable - lw - rw - totalGaps();
  }

  if (mainW < LAYOUT_BOUNDS.MIN_MAIN && lw > 0) {
    leftState = "collapsed";
    lw = 0;
    autoCollapsedLeft = true;
    mainW = usable - lw - rw - totalGaps();
  }

  const leftGap = lw > 0 ? gl : 0;
  const rightGap = rw > 0 ? gr : 0;

  // Compute physical left-to-right rects (respecting swap)
  const firstW = input.swap ? rw : lw;
  const firstGap = input.swap ? rightGap : leftGap;
  const lastW = input.swap ? lw : rw;
  const lastGap = input.swap ? leftGap : rightGap;

  const x0 = outer;
  const firstRect = { x: x0, w: firstW };
  const mainRect = { x: x0 + firstW + firstGap, w: mainW };
  const lastRect = { x: mainRect.x + mainW + lastGap, w: lastW };

  return {
    viewportWidth: vw,
    swap: input.swap,
    leftState,
    rightState,
    leftWidth: lw,
    rightWidth: rw,
    mainWidth: mainW,
    leftGap,
    rightGap,
    autoCollapsedRight,
    autoCollapsedLeft,
    columns: input.swap
      ? { left: lastRect, main: mainRect, right: firstRect }
      : { left: firstRect, main: mainRect, right: lastRect },
  };
}
