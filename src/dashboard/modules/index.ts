import { ModuleRegistry } from "../registry.ts";
import { PLAYBACK_MODULES } from "./playback.ts";
import { LIBRARY_MODULES } from "./library.ts";
import { DISCOVERY_MODULES } from "./discovery.ts";
import { UTILITY_MODULES } from "./utility.ts";
import { ANALYTICS_MODULES } from "./analytics.ts";

export function createDefaultRegistry(): ModuleRegistry {
  const reg = new ModuleRegistry();
  reg.registerAll(PLAYBACK_MODULES);
  reg.registerAll(LIBRARY_MODULES);
  reg.registerAll(DISCOVERY_MODULES);
  reg.registerAll(UTILITY_MODULES);
  reg.registerAll(ANALYTICS_MODULES);
  return reg;
}
