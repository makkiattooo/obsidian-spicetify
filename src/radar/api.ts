/**
 * The only place that talks to Spotify's internal GraphQL for Radar. These operations are undocumented: every failure is
 * classified, and nothing from the request or the session is ever logged.
 */
export type RadarErrorKind = "unsupported" | "network" | "offline" | "graphql" | "malformed" | "timeout";
export class RadarError extends Error {
  readonly kind: RadarErrorKind;
  readonly status?: number;
  constructor(kind: RadarErrorKind, op: string, status?: number) {
    super(`radar ${op}: ${kind}`);
    this.name = "RadarError";
    this.kind = kind;
    this.status = status;
  }
}

/**
 * Persisted-query hashes, used only when the client has not loaded the definition yet (most are lazy, loaded with their page).
 * Read from Spotify 1.3.14 in December 2026. `Spicetify.GraphQL.Definitions` always wins.
 */
export const PERSISTED = {
  queryArtistOverview: "eafb1620d783ece118e72fbfede2b0064483e029d3c1aafafa1c2de0e25a89e7",
  getAlbum: "0b6ce3511e1b02e4a40fa95440f992acbe85080eb308af9194322d708fc1914f",
  queryAlbumMerch: "3ef44ed6f17be67299538fe77faffab4075aeaf9e1085f10fc835592266711b5",
  albumPreRelease: "e1a5537a42c3b8a687f10ae865c3b6776d6d797f8c0c272b2d40dc159a8e1a94",
  concert: "14ad2df47d26f4e3c5314aeb2c055d949a026b32e02095494d1c76671b74ffc9",
  ArtistConcerts: "ef53c43b865496b9890b7167eab1dc614a8949ef9451b3c41184ea888de8bd2b",
  queryArtistDiscographyAll: "5e07d323febb57b4a56a42abbf781490e58764aa45feb6e3dc0591564fc56599",
} as const;
export type Operation = keyof typeof PERSISTED;

const S = (): any => (globalThis as any).Spicetify;

export function definition(op: Operation): unknown {
  return S()?.GraphQL?.Definitions?.[op] ?? { name: op, operation: "query", sha256Hash: PERSISTED[op], value: null };
}

/** At most this many Radar requests at once; the rest wait their turn. */
const LIMIT = 3;
let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(run: () => Promise<T>): Promise<T> {
  if (active >= LIMIT) await new Promise<void>((ok) => waiting.push(ok));
  else active++;
  try { return await run(); }
  finally { const next = waiting.shift(); if (next) next(); else active--; }
}
export const inFlight = (): number => active + waiting.length;

const offline = (): boolean => typeof navigator !== "undefined" && navigator.onLine === false;

export function request(op: Operation, variables: Record<string, unknown>, timeoutMs = 12_000): Promise<any> {
  return slot(async () => {
    const G = S()?.GraphQL;
    if (typeof G?.Request !== "function") throw new RadarError("unsupported", op);
    if (offline()) throw new RadarError("offline", op);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let answer: any;
    try {
      answer = await Promise.race([
        Promise.resolve(G.Request(definition(op), variables)),
        new Promise((_, no) => { timer = setTimeout(() => no(new RadarError("timeout", op)), timeoutMs); }),
      ]);
    } catch (e: any) {
      if (e instanceof RadarError) throw e;
      const status = Number(e?.status ?? e?.code) || undefined;
      throw new RadarError(offline() ? "offline" : /PersistedQueryNotFound/i.test(String(e?.message)) ? "unsupported" : "network", op, status);
    } finally { clearTimeout(timer); }
    // GraphQL reports failures in the body, whatever the HTTP status was. Partial data is kept: the parsers check each part.
    const data = answer?.data;
    if (data && Object.values(data).some((v) => v !== null && v !== undefined)) return data;
    const message = String(answer?.errors?.[0]?.message ?? answer?.message ?? "");
    const status = Number(answer?.code ?? answer?.status) || (/\b429\b/.test(message) ? 429 : undefined);
    if (/PersistedQueryNotFound|unknown operation/i.test(message)) throw new RadarError("unsupported", op, status);
    if (answer?.errors?.length || (status ?? 0) >= 400) throw new RadarError("graphql", op, status);
    throw new RadarError("malformed", op, status);
  });
}
