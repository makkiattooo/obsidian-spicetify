/**
 * Spotify client services that are not on `Spicetify.Platform` in every build. They are resolved by name from the client's own
 * registry; a service the installed version does not have is null, and the function that needs it is not offered.
 */
export function platformService(name: string): any {
  const plat = (globalThis as any).Spicetify?.Platform;
  if (!plat) return null;
  if (plat[name]) return plat[name];
  try {
    const reg = plat.Registry;
    if (reg?._map && typeof reg.resolve === "function") for (const [sym] of reg._map.entries()) if (sym?.description === name) return reg.resolve(sym) ?? null;
  } catch { /* unavailable */ }
  return null;
}
