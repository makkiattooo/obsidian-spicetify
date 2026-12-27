/**
 * Pure modular grid math: collision detection, deterministic collision resolution,
 * optional auto-compaction, responsive column projection, JSON schema validation,
 * versioned migrations, and Undo/Redo stack.
 */
import {
  DASHBOARD_LAYOUT_SCHEMA,
  type DashboardLayout,
  type GridRect,
  type ModuleDefinition,
  type ModuleInstance,
} from "./types.ts";

export function collides(a: GridRect, b: GridRect): boolean {
  if (a.x + a.w <= b.x) return false;
  if (b.x + b.w <= a.x) return false;
  if (a.y + a.h <= b.y) return false;
  if (b.y + b.h <= a.y) return false;
  return true;
}

export function responsiveColumns(widthPx: number): number {
  if (widthPx >= 1100) return 12;
  if (widthPx >= 760) return 8;
  if (widthPx >= 480) return 4;
  return 2;
}

export function clampModuleBounds(
  m: ModuleInstance,
  def: Pick<ModuleDefinition, "minSize" | "maxSize"> | undefined,
  cols: number,
): ModuleInstance {
  const minW = Math.min(cols, def?.minSize.w ?? 2);
  const maxW = Math.min(cols, def?.maxSize.w ?? cols);
  const minH = def?.minSize.h ?? 1;
  const maxH = def?.maxSize.h ?? 12;
  const w = Math.max(minW, Math.min(maxW, Math.round(m.w)));
  const h = Math.max(minH, Math.min(maxH, Math.round(m.h)));
  const x = Math.max(0, Math.min(cols - w, Math.round(m.x)));
  const y = Math.max(0, Math.round(m.y));
  return { ...m, x, y, w, h };
}

/**
 * Predictable push-down collision resolution.
 * Keeps `anchorId` (and locked modules unless anchorId itself is moving) in place
 * and pushes colliding modules downward until no overlaps remain.
 */
export function resolveCollisions(items: ModuleInstance[], anchorId: string, cols = 12): ModuleInstance[] {
  const next = items.map((m) => ({
    ...m,
    w: Math.max(1, Math.min(cols, Math.round(m.w))),
    h: Math.max(1, Math.round(m.h)),
    x: Math.max(0, Math.min(cols - Math.max(1, Math.min(cols, Math.round(m.w))), Math.round(m.x))),
    y: Math.max(0, Math.round(m.y)),
  }));

  const maxPasses = next.length * 4 + 10;
  for (let pass = 0; pass < maxPasses; pass++) {
    let moved = false;
    // Sort top-to-bottom, left-to-right for deterministic resolution
    const order = [...next].sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
    for (let i = 0; i < order.length; i++) {
      const a = order[i];
      if (a.hidden) continue;
      for (let j = i + 1; j < order.length; j++) {
        const b = order[j];
        if (b.hidden) continue;
        if (!collides(a, b)) continue;
        // Anchor stays put; otherwise push the lower/second item down
        if (b.id === anchorId && a.id !== anchorId) {
          a.y = b.y + b.h;
        } else {
          b.y = a.y + a.h;
        }
        moved = true;
      }
    }
    if (!moved) break;
  }
  return next;
}

/** Whether a module may take this place without touching another one. */
export function placementFree(items: readonly ModuleInstance[], id: string, rect: GridRect): boolean {
  return !items.some((m) => m.id !== id && !m.hidden && collides(rect, m));
}

/** For a module that grew where it is: only it moves, to the first free row at or below its own. */
export function settleModule(items: ModuleInstance[], id: string): ModuleInstance[] {
  return items.map((m) => {
    if (m.id !== id) return m;
    let y = m.y;
    while (!placementFree(items, id, { ...m, y })) y++;
    return { ...m, y };
  });
}

/** "Tidy up", only on the user's request: compacts modules upward without creating overlaps. */
export function compactLayout(items: ModuleInstance[], cols = 12): ModuleInstance[] {
  const sorted = [...items].map((m) => ({ ...m })).sort((a, b) => a.y - b.y || a.x - b.x);
  const placed: ModuleInstance[] = [];
  for (const m of sorted) {
    if (m.hidden) {
      placed.push(m);
      continue;
    }
    if (!m.locked) {
      while (m.y > 0) {
        const candidate = { ...m, y: m.y - 1 };
        if (placed.some((p) => !p.hidden && collides(candidate, p))) break;
        m.y--;
      }
    }
    placed.push(m);
  }
  return resolveCollisions(placed, "", cols);
}

/**
 * Projects a 12-column layout onto a narrower responsive column count
 * without losing or clipping any module outside the visible grid.
 */
export function projectLayoutForColumns(items: readonly ModuleInstance[], targetCols: number, baseCols = 12): ModuleInstance[] {
  if (targetCols >= baseCols) {
    return items.map((m) => ({ ...m, x: Math.min(m.x, Math.max(0, targetCols - m.w)), w: Math.min(m.w, targetCols) }));
  }
  const scale = targetCols / baseCols;
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  if (targetCols > 4) {
    // Both edges are rounded, not the width: neighbours keep touching and a full row stays full. Rows stay where the user put them.
    return resolveCollisions(sorted.map((m) => {
      const x = Math.min(targetCols - 1, Math.round(m.x * scale));
      return { ...m, x, w: Math.max(1, Math.min(targetCols, Math.round((m.x + m.w) * scale)) - x) };
    }), "", targetCols);
  }
  // Narrow: cards take the full width or half of it and flow row by row; a card left alone in its row fills it.
  const half = targetCols <= 2 ? targetCols : targetCols / 2;
  const out: ModuleInstance[] = [];
  let x = 0, row = 0;
  const fill = () => { if (x > 0 && x < targetCols) out[out.length - 1].w += targetCols - x; };
  for (const m of sorted) {
    if (m.hidden) { out.unshift({ ...m, x: 0, y: 0, w: half }); continue; }
    const w = m.w >= baseCols * 0.6 ? targetCols : half;
    if (x + w > targetCols) { fill(); x = 0; row++; }
    out.push({ ...m, x, y: row * 1000 + m.y, w });
    x += w;
  }
  fill();
  return compactLayout(out, targetCols);
}

/** Finds the first open (x, y) slot for a new module of size (w, h). */
export function findNextOpenSlot(items: readonly ModuleInstance[], w: number, h: number, cols = 12): { x: number; y: number } {
  const visible = items.filter((m) => !m.hidden);
  const maxY = visible.reduce((acc, m) => Math.max(acc, m.y + m.h), 0);
  const clampedW = Math.min(cols, Math.max(1, w));
  for (let y = 0; y <= maxY + 1; y++) {
    for (let x = 0; x <= cols - clampedW; x++) {
      const rect: GridRect = { x, y, w: clampedW, h };
      if (!visible.some((m) => collides(rect, m))) return { x, y };
    }
  }
  return { x: 0, y: maxY };
}

/** Strips prototype-pollution keys from untrusted JSON objects. */
export function sanitizePlainObject(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, unknown> = Object.create(null);
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    if (v && typeof v === "object" && !Array.isArray(v)) out[k] = sanitizePlainObject(v);
    else if (Array.isArray(v)) out[k] = v.slice(0, 100);
    else out[k] = v;
  }
  return { ...out };
}

/** Validates and migrates an imported or stored DashboardLayout JSON. */
export function validateAndMigrateLayout(
  raw: unknown,
  knownTypes?: ReadonlySet<string>,
): { ok: true; layout: DashboardLayout; warnings: string[] } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Layout must be a JSON object" };
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.modules)) {
    return { ok: false, error: "Layout missing modules array" };
  }

  const warnings: string[] = [];
  const cols = typeof obj.columns === "number" && obj.columns >= 2 && obj.columns <= 24 ? Math.round(obj.columns) : 12;
  const seenIds = new Set<string>();
  const modules: ModuleInstance[] = [];

  for (let i = 0; i < obj.modules.length; i++) {
    const m = obj.modules[i];
    if (!m || typeof m !== "object") {
      warnings.push(`Skipped invalid module at index ${i}`);
      continue;
    }
    const r = m as Record<string, unknown>;
    const type = typeof r.type === "string" ? r.type.trim() : "";
    if (!type) {
      warnings.push(`Skipped module without type at index ${i}`);
      continue;
    }
    if (knownTypes && !knownTypes.has(type)) {
      warnings.push(`Unknown module type "${type}" at index ${i}`);
      continue;
    }
    let id = typeof r.id === "string" && r.id.trim() ? r.id.trim() : `${type}-${i + 1}`;
    while (seenIds.has(id)) id = `${id}-${i}`;
    seenIds.add(id);

    const w = typeof r.w === "number" && Number.isFinite(r.w) ? Math.max(1, Math.min(cols, Math.round(r.w))) : 4;
    const h = typeof r.h === "number" && Number.isFinite(r.h) ? Math.max(1, Math.min(12, Math.round(r.h))) : 2;
    const x = typeof r.x === "number" && Number.isFinite(r.x) ? Math.max(0, Math.min(cols - w, Math.round(r.x))) : 0;
    const y = typeof r.y === "number" && Number.isFinite(r.y) ? Math.max(0, Math.round(r.y)) : 0;

    modules.push({
      id,
      type,
      x,
      y,
      w,
      h,
      hidden: !!r.hidden,
      locked: !!r.locked,
      config: sanitizePlainObject(r.config),
    });
  }

  const layout: DashboardLayout = {
    schemaVersion: DASHBOARD_LAYOUT_SCHEMA,
    id: typeof obj.id === "string" && obj.id.trim() ? obj.id.trim().slice(0, 64) : `layout-${Date.now().toString(36)}`,
    name: typeof obj.name === "string" && obj.name.trim() ? obj.name.trim().slice(0, 64) : "Custom Layout",
    presetId: typeof obj.presetId === "string" ? (obj.presetId as DashboardLayout["presetId"]) : "custom",
    locked: !!obj.locked,
    autoCompact: false, // never pack on our own: a saved "true" was only ever the old default
    columns: cols,
    modules: resolveCollisions(modules, "", cols),
    updatedAt: typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
  };

  return { ok: true, layout, warnings };
}

/** Bounded Undo/Redo stack for dashboard layout editing. */
export class UndoRedoStack<T> {
  private past: T[] = [];
  private future: T[] = [];
  private maxSize: number;

  constructor(maxSize = 40) {
    this.maxSize = maxSize;
  }

  push(state: T): void {
    this.past.push(structuredClone(state));
    if (this.past.length > this.maxSize) this.past.shift();
    this.future = [];
  }

  undo(current: T): T | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(structuredClone(current));
    return structuredClone(prev);
  }

  redo(current: T): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(structuredClone(current));
    return structuredClone(next);
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }
  clear(): void {
    this.past = [];
    this.future = [];
  }
}
