import { Emitter } from "../core/lifecycle.ts";
import { BACKUP_KEY, LEGACY_KEYS, STORAGE_KEY, validateConfig, migrate, type Config } from "./config.ts";

export interface KV {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export function defaultKV(): KV {
  const S = (globalThis as any).Spicetify;
  if (S?.LocalStorage) {
    return {
      get: (k) => S.LocalStorage.get(k),
      set: (k, v) => S.LocalStorage.set(k, v),
      remove: (k) => S.LocalStorage.remove?.(k) ?? globalThis.localStorage?.removeItem(k),
    };
  }
  const ls = globalThis.localStorage;
  return {
    get: (k) => ls?.getItem(k) ?? null,
    set: (k, v) => ls?.setItem(k, v),
    remove: (k) => ls?.removeItem(k),
  };
}

export interface LoadResult {
  config: Config;
  source: "current" | "legacy" | "default" | "recovered";
  migratedFrom: number | null;
  error: string | null;
}

/**
 * Load order: current key → legacy keys (migrated) → backup → defaults.
 * On first migration, the raw legacy blob is copied to BACKUP_KEY so the
 * previous configuration is always recoverable.
 */
export function loadConfig(kv: KV): LoadResult {
  const tryParse = (raw: string | null): unknown => {
    if (!raw) return undefined;
    try {
      return JSON.parse(raw);
    } catch {
      return null; // corrupted
    }
  };
  const current = tryParse(kv.get(STORAGE_KEY));
  if (current && typeof current === "object") {
    return { config: validateConfig(current), source: "current", migratedFrom: null, error: null };
  }
  let error: string | null = current === null ? "corrupted-current" : null;
  for (const key of LEGACY_KEYS) {
    const rawStr = kv.get(key);
    const raw = tryParse(rawStr);
    if (raw && typeof raw === "object") {
      const { from } = migrate(raw);
      if (rawStr && !kv.get(BACKUP_KEY)) safeSet(kv, BACKUP_KEY, rawStr);
      const config = validateConfig(raw);
      safeSet(kv, STORAGE_KEY, JSON.stringify(config));
      return { config, source: "legacy", migratedFrom: from, error };
    }
  }
  const backup = tryParse(kv.get(BACKUP_KEY));
  if (backup && typeof backup === "object") {
    return { config: validateConfig(backup), source: "recovered", migratedFrom: null, error: error ?? "restored-backup" };
  }
  return { config: validateConfig({}), source: "default", migratedFrom: null, error };
}

function safeSet(kv: KV, k: string, v: string): boolean {
  try {
    kv.set(k, v);
    return true;
  } catch {
    return false;
  }
}

type StoreEvents = { change: { prev: Config; next: Config; keys: (keyof Config)[] } };

/** Central config store: immutable snapshots, diffed change events, debounced persistence. */
export class ConfigStore {
  private state: Config;
  private kv: KV;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  readonly events = new Emitter<StoreEvents>();

  constructor(initial: Config, kv: KV) {
    this.state = initial;
    this.kv = kv;
  }

  get(): Config {
    return this.state;
  }

  /** The storage behind the configuration, for features that keep their own bounded records. */
  get storage(): KV {
    return this.kv;
  }

  update(patch: Partial<Config> | ((c: Config) => Partial<Config>)): void {
    const prev = this.state;
    const p = typeof patch === "function" ? patch(prev) : patch;
    const next = validateConfig({ ...prev, ...p });
    const keys = (Object.keys(next) as (keyof Config)[]).filter((k) => JSON.stringify(prev[k]) !== JSON.stringify(next[k]));
    if (keys.length === 0) return;
    this.state = next;
    this.events.emit("change", { prev, next, keys });
    this.scheduleSave();
  }

  replace(next: Config): void {
    const prev = this.state;
    this.state = validateConfig(next);
    const keys = (Object.keys(this.state) as (keyof Config)[]).filter((k) => JSON.stringify(prev[k]) !== JSON.stringify(this.state[k]));
    if (keys.length) this.events.emit("change", { prev, next: this.state, keys });
    this.flush();
  }

  /** Writes a backup of the current config (used before destructive resets/imports). */
  backup(): void {
    safeSet(this.kv, BACKUP_KEY, JSON.stringify(this.state));
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 250);
  }

  flush(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    safeSet(this.kv, STORAGE_KEY, JSON.stringify(this.state));
  }
}
