/**
 * Intelligent Shuffle engine (pure). Produces an ordering of the candidate
 * set using local signals only. Deterministic when given a seed.
 */
import type { ShuffleWeights } from "../state/config.ts";

export type ShuffleMode = "native" | "random" | "balanced" | "discovery" | "favorites" | "rediscover" | "flow" | "diversity" | "album" | "antirepeat" | "custom";

export interface Candidate {
  uri: string;
  title: string;
  artistKey: string; // primary artist uri or name
  albumKey: string;
  durationMs: number;
  saved?: boolean | null;
  /** Position inside the context (album/playlist order). */
  index: number;
}

export interface TrackSignals {
  plays: number;
  completed: number;
  skips: number;
  listenedMs: number;
  lastPlayed: number | null;
}

export interface ShuffleInput {
  mode: ShuffleMode;
  candidates: Candidate[];
  signals: Map<string, TrackSignals>;
  weights: ShuffleWeights;
  now: number;
  seed?: number;
  /** Recently played artist keys (most recent first) to separate from. */
  recentArtists?: string[];
  limit?: number;
}

export interface ShuffleResult {
  order: Candidate[];
  relaxed: boolean; // constraints were relaxed because the set was too small
  explanation: string; // i18n key
}

/** mulberry32 PRNG */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Unbiased Fisher–Yates on a copy. */
export function fisherYates<T>(arr: readonly T[], rand: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Removes duplicate URIs (keeps first occurrence). */
export function dedupe(c: readonly Candidate[]): Candidate[] {
  const seen = new Set<string>();
  return c.filter((x) => (seen.has(x.uri) ? false : (seen.add(x.uri), true)));
}

const DAY = 86_400_000;

/** Per-track base score in [0, ~1] for the given mode. Higher = earlier. */
export function scoreTrack(mode: ShuffleMode, s: TrackSignals | undefined, w: ShuffleWeights, now: number, c: Candidate): number {
  const plays = s?.plays ?? 0;
  const skipRate = s && s.plays > 0 ? s.skips / s.plays : 0;
  const completion = s && s.plays > 0 ? s.completed / s.plays : 0;
  const daysSince = s?.lastPlayed ? (now - s.lastPlayed) / DAY : 365;
  const recency = Math.min(1, daysSince / 60); // 0 = just played, 1 = 2+ months
  const familiarity = 1 - 1 / (1 + plays / 3); // 0..1
  const favorite = Math.min(1, 0.6 * completion + 0.4 * familiarity + (c.saved ? 0.25 : 0));
  switch (mode) {
    case "discovery":
      return 1 - familiarity - 0.3 * skipRate;
    case "favorites":
      return favorite - w.skipPenalty * skipRate;
    case "rediscover":
      return recency * (0.5 + 0.5 * familiarity) - 0.3 * skipRate;
    case "antirepeat":
      return recency;
    case "custom":
      return w.favoritePreference * favorite + w.rediscoveryPreference * recency - w.skipPenalty * skipRate;
    case "balanced":
    default:
      return 0.4 * recency + 0.3 * favorite + 0.3 * (1 - familiarity) - 0.5 * w.skipPenalty * skipRate;
  }
}

export function explanationKey(mode: ShuffleMode): string {
  return `shuffle_explain_${mode}`;
}

export function intelligentShuffle(input: ShuffleInput): ShuffleResult {
  const { mode, weights: w, now } = input;
  const rand = rng(input.seed ?? (Math.random() * 2 ** 32) >>> 0);
  const base = dedupe(input.candidates);
  const limit = Math.min(input.limit ?? base.length, base.length);
  const explanation = explanationKey(mode);
  if (base.length === 0) return { order: [], relaxed: false, explanation };

  if (mode === "random" || mode === "native") return { order: fisherYates(base, rand).slice(0, limit), relaxed: false, explanation };

  if (mode === "album") {
    // Shuffle albums, keep in-album track order.
    const groups = new Map<string, Candidate[]>();
    for (const c of base) (groups.get(c.albumKey) ?? groups.set(c.albumKey, []).get(c.albumKey)!).push(c);
    const albums = fisherYates([...groups.values()], rand);
    return { order: albums.flatMap((g) => g.sort((a, b) => a.index - b.index)).slice(0, limit), relaxed: false, explanation };
  }

  // Recent-track exclusion (relaxed when it would starve a small set).
  let pool = base;
  let relaxed = false;
  if (w.recentExclusionHours > 0) {
    const cutoff = now - w.recentExclusionHours * 3_600_000;
    const fresh = base.filter((c) => !((input.signals.get(c.uri)?.lastPlayed ?? 0) > cutoff));
    if (fresh.length >= Math.min(limit, Math.max(5, base.length * 0.3))) pool = fresh.concat(base.filter((c) => !fresh.includes(c)));
    else relaxed = true;
  }

  // Score with randomness: score' = (1-r)*score + r*U. Keys sorted desc.
  const r = mode === "flow" ? Math.max(0.15, w.randomness * 0.5) : w.randomness;
  const scored = pool.map((c) => ({ c, k: (1 - r) * scoreTrack(mode, input.signals.get(c.uri), w, now, c) + r * rand() }));
  scored.sort((a, b) => b.k - a.k);

  if (mode === "flow") return { order: flowOrder(scored.map((x) => x.c), limit), relaxed, explanation };

  const sep = mode === "diversity" ? Math.max(w.artistSeparation, 4) : mode === "antirepeat" ? Math.max(w.artistSeparation, 3) : Math.round(w.artistSeparation * (0.5 + w.diversity / 2));
  const res = separateArtists(scored.map((x) => x.c), sep, limit, input.recentArtists ?? []);
  return { order: res.order, relaxed: relaxed || res.relaxed, explanation };
}

/**
 * Greedy artist separation: pick the best-ranked candidate whose artist did
 * not appear in the last `gap` picks. If none qualifies, relax by taking the
 * best remaining (prevents starvation and infinite loops: each iteration
 * consumes exactly one candidate).
 */
export function separateArtists(ranked: Candidate[], gap: number, limit: number, recent: string[] = []): { order: Candidate[]; relaxed: boolean } {
  const remaining = ranked.slice();
  const out: Candidate[] = [];
  const window: string[] = recent.slice(0, gap);
  let relaxed = false;
  while (out.length < limit && remaining.length) {
    let idx = gap > 0 ? remaining.findIndex((c) => !window.includes(c.artistKey)) : 0;
    if (idx === -1) {
      idx = 0;
      relaxed = true;
    }
    const [c] = remaining.splice(idx, 1);
    out.push(c);
    if (gap > 0) {
      window.unshift(c.artistKey);
      if (window.length > gap) window.length = gap;
    }
  }
  return { order: out, relaxed };
}

/**
 * Flow: metadata-only coherence (audio features are not reliably accessible).
 * Chains tracks by shared album/artist and similar duration, starting from
 * the best-scored track. O(n * window).
 */
export function flowOrder(ranked: Candidate[], limit: number): Candidate[] {
  if (!ranked.length) return [];
  const rest = ranked.slice(1);
  const out = [ranked[0]];
  while (out.length < limit && rest.length) {
    const last = out[out.length - 1];
    let best = 0, bestScore = -Infinity;
    const window = Math.min(rest.length, 40);
    for (let i = 0; i < window; i++) {
      const c = rest[i];
      const d = Math.abs(c.durationMs - last.durationMs) / Math.max(1, last.durationMs);
      const sc = (c.albumKey === last.albumKey ? 0.6 : 0) + (c.artistKey === last.artistKey ? 0.25 : 0) - Math.min(1, d) * 0.5 - i * 0.01;
      if (sc > bestScore) {
        bestScore = sc;
        best = i;
      }
    }
    out.push(rest.splice(best, 1)[0]);
  }
  return out;
}
