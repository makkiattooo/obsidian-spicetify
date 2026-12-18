/**
 * Centralized Dashboard Module Registry.
 */
import type { ModuleCategory, ModuleDefinition, ModuleInstance } from "./types.ts";

export class ModuleRegistry {
  private defs = new Map<string, ModuleDefinition>();

  register(def: ModuleDefinition): void {
    this.defs.set(def.type, def);
  }

  registerAll(list: readonly ModuleDefinition[]): void {
    for (const d of list) this.register(d);
  }

  get(type: string): ModuleDefinition | undefined {
    return this.defs.get(type);
  }

  has(type: string): boolean {
    return this.defs.has(type);
  }

  types(): Set<string> {
    return new Set(this.defs.keys());
  }

  all(): ModuleDefinition[] {
    return [...this.defs.values()];
  }

  byCategory(cat: ModuleCategory): ModuleDefinition[] {
    return this.all().filter((d) => d.category === cat);
  }

  search(query: string): ModuleDefinition[] {
    const q = query.trim().toLowerCase();
    if (!q) return this.all();
    return this.all().filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.type.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q),
    );
  }

  createInstance(type: string, pos: { x: number; y: number }, configOverrides: Record<string, unknown> = {}): ModuleInstance | null {
    const def = this.defs.get(type);
    if (!def) return null;
    return {
      id: `${type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      x: pos.x,
      y: pos.y,
      w: def.defaultSize.w,
      h: def.defaultSize.h,
      config: { ...def.defaultConfig, ...configOverrides },
    };
  }
}
