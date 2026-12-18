/**
 * Home context engine: everything that decides WHAT the Home header says, with no DOM and no globals.
 * The clock is injectable, so every boundary (period changes, midnight, DST, weekends, seasons, holidays) is deterministic in tests.
 * It never invents data: each message is only produced from inputs that were actually supplied.
 */
import { t, tp } from "../i18n/index.ts";

export type Period = "lateNight" | "morning" | "lateMorning" | "midday" | "afternoon" | "evening" | "night";
export const PERIODS: readonly Period[] = ["lateNight", "morning", "lateMorning", "midday", "afternoon", "evening", "night"];
export const VARIANTS_PER_PERIOD = 8;

export type GreetingStyle = "minimal" | "friendly" | "expressive" | "custom";
export type TimeFormat = "auto" | "12h" | "24h";
export type DateMode = "full" | "short" | "hidden";

export interface PersonalizationPrefs {
  dynamicGreetings: boolean;
  displayName: string;
  contextMessages: boolean;
  statsInGreeting: boolean;
  seasonal: boolean;
  holidays: boolean;
  atmosphere: boolean;
  contextRecs: boolean;
  greetingStyle: GreetingStyle;
  customGreeting: string;
  timeFormat: TimeFormat;
  dateMode: DateMode;
}

export const DEFAULT_PERSONALIZATION: PersonalizationPrefs = {
  dynamicGreetings: true,
  displayName: "",
  contextMessages: true,
  statsInGreeting: true,
  seasonal: false,
  holidays: false,
  atmosphere: false,
  contextRecs: true,
  greetingStyle: "friendly",
  customGreeting: "",
  timeFormat: "auto",
  dateMode: "full",
};

/** 00–04 late night · 05–08 morning · 09–11 late morning · 12–13 midday · 14–16 afternoon · 17–20 evening · 21–23 night. */
export function periodOf(hour: number): Period {
  if (hour < 5) return "lateNight";
  if (hour < 9) return "morning";
  if (hour < 12) return "lateMorning";
  if (hour < 14) return "midday";
  if (hour < 17) return "afternoon";
  if (hour < 21) return "evening";
  return "night";
}

const PERIOD_START_HOURS = [0, 5, 9, 12, 14, 17, 21];

/** Next instant (ms) at which the period or the calendar day changes. Built from local-time constructors, so DST-safe. */
export function nextBoundary(nowMs: number): number {
  const d = new Date(nowMs);
  for (const h of PERIOD_START_HOURS) {
    const c = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, 0, 0, 0).getTime();
    if (c > nowMs) return c;
  }
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime();
}

/** Small deterministic string hash (FNV-1a). */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * Chooses a greeting variant once per period and remembers it, so the header never flickers between phrasings
 * while the session lasts. A new day (or reload) may pick a different variant.
 */
export class VariantPicker {
  private seed: string;
  private chosen = new Map<string, number>();
  constructor(seed: string) { this.seed = seed; }
  pick(dayKey: string, period: Period, style: GreetingStyle): number {
    const range: [number, number] = style === "expressive" ? [5, 8] : style === "friendly" ? [1, 4] : [1, 1];
    const k = `${dayKey}|${period}|${style}`;
    let v = this.chosen.get(k);
    if (v === undefined) {
      v = range[0] + (hash32(`${this.seed}|${k}`) % (range[1] - range[0] + 1));
      this.chosen.set(k, v);
    }
    return v;
  }
}

export const dayKeyOf = (d: Date): string => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

export function greetingKey(period: Period, variant: number): string {
  return `home.greet.${period}.${variant}`;
}

/** Greeting text. Names are only attached to greetings that do not end in punctuation ("Still awake?" stays a question). */
export function buildGreeting(o: { now: Date; prefs: PersonalizationPrefs; spotifyName: string; picker: VariantPicker }): string {
  const { now, prefs } = o;
  const name = (prefs.displayName.trim() || o.spotifyName.trim()).slice(0, 60);
  const period = periodOf(now.getHours());
  if (!prefs.dynamicGreetings) {
    const base = now.getHours() < 12 ? t("home.greeting.morning") : now.getHours() < 18 ? t("home.greeting.afternoon") : t("home.greeting.evening");
    return name ? t("home.greeting.named", { greeting: base, name }) : base;
  }
  if (prefs.greetingStyle === "custom" && prefs.customGreeting.trim()) {
    const base = t(greetingKey(period, 1));
    return prefs.customGreeting.replace(/\{name\}/g, name).replace(/\{greeting\}/g, base).replace(/\s+,/g, ",").trim().slice(0, 120);
  }
  const style: GreetingStyle = prefs.greetingStyle === "custom" ? "friendly" : prefs.greetingStyle;
  const variant = o.picker.pick(dayKeyOf(now), period, style);
  const base = t(greetingKey(period, variant));
  if (name && !/[?!.…？！。]$/.test(base)) return t("home.greeting.named", { greeting: base, name });
  return base;
}

export type Holiday = "christmasEve" | "christmas" | "newYearsEve" | "newYearsDay";
export function holidayOn(d: Date): Holiday | null {
  const m = d.getMonth() + 1, day = d.getDate();
  if (m === 12 && day === 24) return "christmasEve";
  if (m === 12 && day === 25) return "christmas";
  if (m === 12 && day === 31) return "newYearsEve";
  if (m === 1 && day === 1) return "newYearsDay";
  return null;
}

export type Season = "spring" | "summer" | "autumn" | "winter";
const SOUTHERN = /^(Australia|Pacific\/(Auckland|Fiji|Tongatapu)|America\/(Sao_Paulo|Argentina|Santiago|Montevideo|Asuncion|La_Paz)|Africa\/(Johannesburg|Maputo|Harare|Windhoek))/;
const TROPICAL = /^(Asia\/(Jakarta|Singapore|Kuala_Lumpur|Manila|Bangkok|Ho_Chi_Minh|Colombo|Makassar|Pontianak)|Africa\/(Lagos|Nairobi|Kinshasa|Accra|Addis_Ababa)|America\/(Bogota|Guayaquil|Panama|Caracas))/;

/** Meteorological season for the user's hemisphere (from the IANA time zone). Tropical zones have none: returns null. */
export function seasonOf(d: Date, timeZone: string): { season: Season; dayInSeason: number } | null {
  if (TROPICAL.test(timeZone)) return null;
  const southern = SOUTHERN.test(timeZone);
  const m = d.getMonth(); // 0-based
  const northern: Season = m >= 2 && m <= 4 ? "spring" : m >= 5 && m <= 7 ? "summer" : m >= 8 && m <= 10 ? "autumn" : "winter";
  const flip: Record<Season, Season> = { spring: "autumn", summer: "winter", autumn: "spring", winter: "summer" };
  const season = southern ? flip[northern] : northern;
  const startMonth = [2, 5, 8, 11][["spring", "summer", "autumn", "winter"].indexOf(northern)];
  const start = new Date(d.getFullYear() - (startMonth === 11 && m < 2 ? 1 : 0), startMonth, 1);
  return { season, dayInSeason: Math.floor((d.getTime() - start.getTime()) / 86_400_000) + 1 };
}

export interface ContextInput {
  now: Date;
  timeZone: string;
  /** Spotify display name or "" */
  name: string;
  hasTrack: boolean;
  playing: boolean | null;
  trackTitle: string;
  /** Today's listening in ms, or null when history is off/unavailable (never 0-as-unknown). */
  todayMs: number | null;
  /** Current consecutive-day streak and the best streak, or null when unavailable. */
  streak: number | null;
  longestStreak: number | null;
  topArtistWeek: string | null;
  /** Whole days since the last recorded listening, or null when unknown. */
  daysInactive: number | null;
}

export interface ContextMessage { id: string; text: string }

const daysInMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();

/** Candidate ids in priority order for the inputs; the first one wins. Exported for tests. */
export function contextCandidates(i: ContextInput, p: PersonalizationPrefs): string[] {
  const out: string[] = [];
  const d = i.now, wd = d.getDay(), hr = d.getHours(), day = d.getDate();
  const hol = p.holidays ? holidayOn(d) : null;
  if (hol) out.push(hol);
  if (p.statsInGreeting && i.daysInactive !== null && i.daysInactive >= 3) out.push(i.name ? "welcomeBackNamed" : "welcomeBack");
  if (wd === 5 && hr >= 17) out.push("fridayEvening");
  if (p.statsInGreeting && i.streak !== null && i.longestStreak !== null && i.streak >= 3 && i.streak >= i.longestStreak) out.push("streakBeat");
  if (i.hasTrack && i.playing === false && i.trackTitle) out.push("paused");
  if (p.statsInGreeting && i.todayMs !== null && i.todayMs >= 60_000) out.push("today");
  if (p.statsInGreeting && i.streak !== null && i.streak >= 2) out.push("streak");
  if (p.statsInGreeting && i.topArtistWeek) out.push("topArtist");
  if (day <= 2) out.push("monthStart");
  if (d.getMonth() === 0 && day >= 2 && day <= 7) out.push("yearStart");
  if (d.getMonth() === 11 && day >= 27 && day <= 30) out.push("yearEnd");
  else if (day === daysInMonth(d)) out.push("monthEnd");
  if (wd === 1 && hr >= 5 && hr < 12) out.push("mondayMorning");
  if (wd === 0 || wd === 6) out.push("weekend");
  if (p.seasonal) {
    const s = seasonOf(d, i.timeZone);
    if (s && s.dayInSeason <= 14) out.push(s.season);
  }
  if (periodOf(hr) === "lateNight") out.push("lateNight");
  out.push("discover");
  return out;
}

export function renderMessage(id: string, i: ContextInput): string {
  const fmtDur = (ms: number) => {
    const mins = Math.max(0, Math.floor(ms / 60_000));
    const h = Math.floor(mins / 60), m = mins % 60;
    return h > 0 ? t("home.msg.dur.hm", { h, m }) : t("home.msg.dur.m", { m });
  };
  switch (id) {
    case "welcomeBackNamed": return t("home.msg.welcomeBackNamed", { name: i.name });
    case "streak": return tp("home.msg.streak", i.streak ?? 0);
    case "paused": return t("home.msg.paused", { title: i.trackTitle });
    case "today": return t("home.msg.today", { time: fmtDur(i.todayMs ?? 0) });
    case "topArtist": return t("home.msg.topArtist", { artist: i.topArtistWeek ?? "" });
    default: return t(`home.msg.${id}`);
  }
}

export function buildContextMessage(i: ContextInput, p: PersonalizationPrefs): ContextMessage | null {
  if (!p.contextMessages) return null;
  const id = contextCandidates(i, p)[0];
  return { id, text: renderMessage(id, i) };
}

export type Atmosphere = "morning" | "afternoon" | "evening" | "night";
/** Visual atmosphere for the hour: warm morning, neutral afternoon, deeper evening, AMOLED-dark night. */
export function atmosphereOf(hour: number): Atmosphere {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

/**
 * Re-evaluates when the period/day actually changes (one timer to the next boundary, no polling) and when the app
 * becomes visible/focused again (covers system sleep: a timer that fired late, or not at all, is reconciled).
 */
/** The slice of `document` the clock needs (tests pass a fake). */
export interface ClockDoc {
  hidden: boolean;
  addEventListener(type: string, fn: () => void): void;
  removeEventListener(type: string, fn: () => void): void;
}

export class ContextClock {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastKey = "";
  private disposed = false;
  private clock: () => number;
  private onChange: () => void;
  private listeners: [string, () => void][] = [];
  private doc: ClockDoc | null;
  private st: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  private ct: (h: ReturnType<typeof setTimeout>) => void;

  constructor(o: {
    onChange: () => void;
    clock?: () => number;
    doc?: ClockDoc;
    setTimeout?: ContextClock["st"];
    clearTimeout?: ContextClock["ct"];
  }) {
    this.onChange = o.onChange;
    this.clock = o.clock ?? Date.now;
    this.doc = o.doc ?? (typeof document !== "undefined" ? (document as unknown as ClockDoc) : null);
    this.st = o.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
    this.ct = o.clearTimeout ?? ((h) => clearTimeout(h));
  }

  private keyNow(): string {
    const d = new Date(this.clock());
    return `${dayKeyOf(d)}|${periodOf(d.getHours())}`;
  }

  start(): void {
    this.lastKey = this.keyNow();
    this.arm();
    const recheck = () => this.check();
    if (this.doc) {
      this.doc.addEventListener("visibilitychange", recheck);
      this.listeners.push(["visibilitychange", recheck]);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("focus", recheck);
      this.listeners.push(["focus", recheck]);
    }
  }

  private arm(): void {
    if (this.timer) this.ct(this.timer);
    const now = this.clock();
    const wait = Math.max(1000, Math.min(nextBoundary(now) - now + 50, 2_000_000_000));
    this.timer = this.st(() => { this.timer = null; this.check(); }, wait);
  }

  /** Called by the timer, on wake/visibility, and by tests. */
  check(): void {
    if (this.disposed) return;
    const k = this.keyNow();
    if (k !== this.lastKey) {
      this.lastKey = k;
      this.onChange();
    }
    this.arm();
  }

  pending(): boolean { return this.timer !== null; }

  dispose(): void {
    this.disposed = true;
    if (this.timer) this.ct(this.timer);
    this.timer = null;
    for (const [type, fn] of this.listeners.splice(0)) {
      if (type === "focus" && typeof window !== "undefined") window.removeEventListener("focus", fn);
      else this.doc?.removeEventListener(type, fn);
    }
  }
}
