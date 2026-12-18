import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ContextClock, DEFAULT_PERSONALIZATION, PERIODS, VariantPicker, VARIANTS_PER_PERIOD, atmosphereOf, buildContextMessage, buildGreeting,
  contextCandidates, greetingKey, holidayOn, nextBoundary, periodOf, seasonOf, type ContextInput, type PersonalizationPrefs,
} from "../../src/home/context.ts";
import { DICTS, SUPPORTED_LOCALES, setLocale, t } from "../../src/i18n/index.ts";

const at = (y: number, mo: number, d: number, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi, 0, 0);
const prefs = (o: Partial<PersonalizationPrefs> = {}): PersonalizationPrefs => ({ ...DEFAULT_PERSONALIZATION, ...o });
const input = (now: Date, o: Partial<ContextInput> = {}): ContextInput => ({
  now, timeZone: "Europe/Warsaw", name: "", hasTrack: false, playing: null, trackTitle: "", todayMs: null, streak: null, longestStreak: null, topArtistWeek: null, daysInactive: null, ...o,
});

describe("Home context engine", () => {
  it("maps every time-of-day boundary to the right period", () => {
    const table: [number, string][] = [[0, "lateNight"], [4, "lateNight"], [5, "morning"], [8, "morning"], [9, "lateMorning"], [11, "lateMorning"], [12, "midday"], [13, "midday"], [14, "afternoon"], [16, "afternoon"], [17, "evening"], [20, "evening"], [21, "night"], [23, "night"]];
    for (const [h, p] of table) assert.equal(periodOf(h), p, `hour ${h}`);
  });

  it("finds the next boundary, including midnight and the day after", () => {
    assert.equal(nextBoundary(at(2026, 3, 10, 4, 59).getTime()), at(2026, 3, 10, 5, 0).getTime());
    assert.equal(nextBoundary(at(2026, 3, 10, 5, 0).getTime()), at(2026, 3, 10, 9, 0).getTime());
    assert.equal(nextBoundary(at(2026, 3, 10, 21, 0).getTime()), at(2026, 3, 11, 0, 0).getTime());
    assert.equal(nextBoundary(at(2026, 12, 31, 23, 59).getTime()), at(2027, 1, 1, 0, 0).getTime());
    for (let h = 0; h < 24; h++) assert.ok(nextBoundary(at(2026, 6, 1, h, 30).getTime()) > at(2026, 6, 1, h, 30).getTime());
  });

  it("every greeting variant exists in all 15 languages for all 7 periods", () => {
    for (const loc of SUPPORTED_LOCALES) {
      const d = DICTS[loc] as Record<string, string>;
      for (const p of PERIODS) for (let v = 1; v <= VARIANTS_PER_PERIOD; v++) assert.ok(d[greetingKey(p, v)]?.trim(), `${loc} ${p}.${v}`);
    }
    assert.equal(VARIANTS_PER_PERIOD, 8);
  });

  it("greetings are stable for a session, vary by style, and attach the name only to unpunctuated greetings", () => {
    setLocale("en-US");
    const picker = new VariantPicker("seed-a");
    const noon = at(2026, 3, 10, 7, 0);
    const first = buildGreeting({ now: noon, prefs: prefs(), spotifyName: "Ada", picker });
    for (let i = 0; i < 25; i++) assert.equal(buildGreeting({ now: new Date(noon.getTime() + i * 60_000), prefs: prefs(), spotifyName: "Ada", picker }), first);
    assert.equal(buildGreeting({ now: noon, prefs: prefs({ greetingStyle: "minimal" }), spotifyName: "Ada", picker }), "Good morning, Ada");
    assert.equal(buildGreeting({ now: noon, prefs: prefs({ greetingStyle: "minimal" }), spotifyName: "", picker }), "Good morning");
    const exp = buildGreeting({ now: noon, prefs: prefs({ greetingStyle: "expressive" }), spotifyName: "Ada", picker });
    assert.ok(/[!?]$/.test(exp) && !exp.includes("Ada"), exp);
    assert.equal(buildGreeting({ now: at(2026, 3, 10, 2, 0), prefs: prefs({ greetingStyle: "minimal" }), spotifyName: "Ada", picker }), "Still awake?");
  });

  it("display name override, custom greeting and the static (non-dynamic) fallback", () => {
    setLocale("en-US");
    const picker = new VariantPicker("s");
    const now = at(2026, 3, 10, 19, 0);
    assert.equal(buildGreeting({ now, prefs: prefs({ greetingStyle: "minimal", displayName: "Zed" }), spotifyName: "Ada", picker }), "Good evening, Zed");
    assert.equal(buildGreeting({ now, prefs: prefs({ greetingStyle: "custom", customGreeting: "Yo {name}! {greeting}" }), spotifyName: "Ada", picker }), "Yo Ada! Good evening");
    assert.equal(buildGreeting({ now, prefs: prefs({ dynamicGreetings: false }), spotifyName: "", picker }), "Good evening");
  });

  it("a different session seed can choose a different variant, never an out-of-range one", () => {
    const seen = new Set<number>();
    for (let i = 0; i < 40; i++) seen.add(new VariantPicker(`s${i}`).pick("2026-3-10", "evening", "friendly"));
    assert.ok([...seen].every((v) => v >= 1 && v <= 4) && seen.size > 1);
    for (let i = 0; i < 40; i++) { const v = new VariantPicker(`x${i}`).pick("d", "night", "expressive"); assert.ok(v >= 5 && v <= 8); }
  });

  it("holidays and seasons: opt-in, hemisphere-aware, none in the tropics", () => {
    assert.equal(holidayOn(at(2026, 12, 24)), "christmasEve");
    assert.equal(holidayOn(at(2026, 12, 25)), "christmas");
    assert.equal(holidayOn(at(2026, 12, 31)), "newYearsEve");
    assert.equal(holidayOn(at(2027, 1, 1)), "newYearsDay");
    assert.equal(holidayOn(at(2026, 6, 15)), null);
    assert.equal(seasonOf(at(2026, 4, 3), "Europe/Warsaw")?.season, "spring");
    assert.equal(seasonOf(at(2026, 4, 3), "Australia/Sydney")?.season, "autumn");
    assert.equal(seasonOf(at(2026, 4, 3), "Asia/Jakarta"), null);
    assert.equal(seasonOf(at(2026, 1, 5), "Europe/Warsaw")?.season, "winter");
    assert.equal(contextCandidates(input(at(2026, 12, 25, 10)), prefs()).includes("christmas"), false, "holidays are off by default");
    assert.equal(contextCandidates(input(at(2026, 12, 25, 10)), prefs({ holidays: true }))[0], "christmas");
    assert.ok(contextCandidates(input(at(2026, 3, 3, 10)), prefs({ seasonal: true })).includes("spring"));
    assert.ok(!contextCandidates(input(at(2026, 3, 25, 10)), prefs({ seasonal: true })).includes("spring"), "only the first two weeks of a season");
  });

  it("calendar messages: Friday evening, Monday morning, weekend, month/year edges", () => {
    const c = (d: Date, p = prefs()) => contextCandidates(input(d), p)[0];
    assert.equal(c(at(2026, 3, 13, 18)), "fridayEvening"); // Friday
    assert.equal(c(at(2026, 3, 9, 8)), "mondayMorning");
    assert.equal(c(at(2026, 3, 14, 15)), "weekend");
    assert.equal(c(at(2026, 3, 1, 15)), "monthStart"); // Sunday 1st: month start outranks weekend
    assert.equal(c(at(2026, 3, 31, 15)), "monthEnd");
    assert.equal(c(at(2026, 1, 4, 15)), "yearStart");
    assert.equal(c(at(2026, 12, 29, 15)), "yearEnd");
    assert.equal(c(at(2026, 3, 11, 3)), "lateNight");
    assert.equal(c(at(2026, 3, 11, 15)), "discover");
  });

  it("data-backed messages appear only when supported by data and prefs; unavailable is not zero", () => {
    setLocale("en-US");
    const now = at(2026, 3, 11, 15);
    assert.equal(contextCandidates(input(now, { todayMs: null }), prefs()).includes("today"), false);
    assert.equal(contextCandidates(input(now, { todayMs: 0 }), prefs()).includes("today"), false);
    assert.equal(buildContextMessage(input(now, { todayMs: 159 * 60_000 }), prefs())?.text, "You've listened to 2 h 39 min of music today.");
    assert.equal(buildContextMessage(input(now, { todayMs: 159 * 60_000 }), prefs({ statsInGreeting: false }))?.id, "discover");
    assert.equal(buildContextMessage(input(now, { topArtistWeek: "Daft Punk" }), prefs())?.text, "Your most-played artist this week is Daft Punk.");
    assert.equal(buildContextMessage(input(now, { streak: 5, longestStreak: 5 }), prefs())?.id, "streakBeat");
    assert.equal(buildContextMessage(input(now, { streak: 4, longestStreak: 9 }), prefs())?.text, "You're on a 4-day listening streak.");
    assert.equal(buildContextMessage(input(now, { daysInactive: 6, name: "Ada" }), prefs())?.text, "Welcome back, Ada.");
    assert.equal(buildContextMessage(input(now, { daysInactive: 6 }), prefs())?.text, "Welcome back.");
    assert.equal(buildContextMessage(input(now, { daysInactive: 1 }), prefs())?.id, "discover");
    assert.equal(buildContextMessage(input(now, { hasTrack: true, playing: false, trackTitle: "Xanadu" }), prefs())?.text, "Paused on Xanadu. Ready when you are.");
    assert.equal(buildContextMessage(input(now, { hasTrack: true, playing: true, trackTitle: "Xanadu" }), prefs())?.id, "discover");
    assert.equal(buildContextMessage(input(now), prefs({ contextMessages: false })), null);
  });

  it("messages localize with locale plurals and without concatenated fragments", () => {
    const now = at(2026, 3, 11, 15);
    setLocale("pl-PL");
    assert.equal(buildContextMessage(input(now, { streak: 3, longestStreak: 9 }), prefs())?.text, "Seria słuchania: 3 dni.");
    assert.equal(buildContextMessage(input(now, { streak: 5, longestStreak: 9 }), prefs())?.text, "Seria słuchania: 5 dni.");
    setLocale("ja-JP");
    assert.equal(buildContextMessage(input(now, { todayMs: 159 * 60_000 }), prefs())?.text, "今日は音楽を 2時間39分 聴きました。");
    setLocale("de-DE");
    assert.equal(buildContextMessage(input(now, { streak: 1, longestStreak: 9, todayMs: null }), prefs({ statsInGreeting: true }))?.id, "discover");
    setLocale("en-US");
    assert.ok(t("home.msg.today", { time: "X" }).includes("X"));
  });

  it("atmosphere follows the hour", () => {
    assert.deepEqual([4, 5, 11, 12, 16, 17, 20, 21, 23].map(atmosphereOf), ["night", "morning", "morning", "afternoon", "afternoon", "evening", "evening", "night", "night"]);
  });
});

/* ---- ContextClock: injected clock + fake timers ---- */
function fakeTimers() {
  const pending = new Map<number, { fn: () => void; at: number }>();
  let id = 0;
  return {
    setTimeout: ((fn: () => void, ms: number) => { id++; pending.set(id, { fn, at: ms }); return id as unknown as ReturnType<typeof setTimeout>; }),
    clearTimeout: ((h: ReturnType<typeof setTimeout>) => { pending.delete(h as unknown as number); }),
    pending,
    fire() { const [k, v] = [...pending.entries()][0] ?? []; if (k !== undefined) { pending.delete(k); v.fn(); } },
  };
}
function fakeDoc() {
  const l = new Map<string, Set<() => void>>();
  return {
    hidden: false,
    addEventListener: (t: string, f: () => void) => { (l.get(t) ?? l.set(t, new Set()).get(t)!).add(f); },
    removeEventListener: (t: string, f: () => void) => { l.get(t)?.delete(f); },
    emit: (t: string) => l.get(t)?.forEach((f) => f()),
    count: () => [...l.values()].reduce((n, s) => n + s.size, 0),
  };
}

describe("ContextClock (boundary timer, sleep/wake, cleanup)", () => {
  it("fires once per period change and across midnight, never polls", () => {
    let now = at(2026, 3, 10, 20, 59).getTime();
    const tm = fakeTimers(), doc = fakeDoc();
    let changes = 0;
    const c = new ContextClock({ onChange: () => changes++, clock: () => now, doc, setTimeout: tm.setTimeout, clearTimeout: tm.clearTimeout });
    c.start();
    assert.equal(tm.pending.size, 1);
    assert.ok([...tm.pending.values()][0].at <= 61_000 + 50, "armed for the next boundary, not a fixed poll");
    now = at(2026, 3, 10, 21, 0).getTime() + 10; tm.fire();
    assert.equal(changes, 1);
    now = at(2026, 3, 11, 0, 0).getTime() + 10; tm.fire();
    assert.equal(changes, 2, "midnight is a new period and a new day");
    assert.equal(tm.pending.size, 1);
    c.dispose();
  });

  it("system wake: a visibility event reconciles a missed timer", () => {
    let now = at(2026, 3, 10, 22, 0).getTime();
    const tm = fakeTimers(), doc = fakeDoc();
    let changes = 0;
    const c = new ContextClock({ onChange: () => changes++, clock: () => now, doc, setTimeout: tm.setTimeout, clearTimeout: tm.clearTimeout });
    c.start();
    now = at(2026, 3, 11, 8, 0).getTime(); // laptop slept overnight; the timer never fired
    doc.emit("visibilitychange");
    assert.equal(changes, 1);
    doc.emit("visibilitychange");
    assert.equal(changes, 1, "no change, no notification");
    c.dispose();
  });

  it("cleans up every timer and listener on dispose, and ignores late events", () => {
    const now = at(2026, 3, 10, 10, 0).getTime();
    const tm = fakeTimers(), doc = fakeDoc();
    let changes = 0;
    const c = new ContextClock({ onChange: () => changes++, clock: () => now, doc, setTimeout: tm.setTimeout, clearTimeout: tm.clearTimeout });
    c.start();
    assert.ok(doc.count() >= 1 && tm.pending.size === 1);
    c.dispose();
    assert.equal(tm.pending.size, 0);
    assert.equal(doc.count(), 0);
    c.check();
    assert.equal(changes, 0);
    assert.equal(c.pending(), false);
  });

  it("DST: boundaries built from local time stay strictly increasing across a clock change", () => {
    let t0 = new Date(2026, 2, 28, 12, 0).getTime();
    for (let i = 0; i < 12; i++) { const n = nextBoundary(t0); assert.ok(n > t0); t0 = n; }
  });
});

describe("Personalization config", () => {
  it("is on by default for greetings, off for visual atmosphere, seasons and holidays", () => {
    assert.equal(DEFAULT_PERSONALIZATION.dynamicGreetings, true);
    assert.equal(DEFAULT_PERSONALIZATION.atmosphere, false);
    assert.equal(DEFAULT_PERSONALIZATION.holidays, false);
    assert.equal(DEFAULT_PERSONALIZATION.seasonal, false);
  });
});
