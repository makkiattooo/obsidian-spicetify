import { it as test } from "node:test";
import assert from "node:assert/strict";
import { ConnectService } from "../../src/playback/connect.ts";

function client(late = false) {
  const fns = new Set<(e: unknown) => void>();
  const dev = (id: string, x = {}) => ({ id, connectStateId: id, name: id, type: "computer", isLocal: id === "pc", isActive: false, isConnecting: false, ...x });
  const state: any = { devices: [dev("pc", { isActive: true }), dev("tv", { type: "tv" })] };
  const calls: string[] = [];
  const api: any = { state, updateListOfDevices: async () => {}, getEvents: () => ({ addListener: (_: string, f: any) => fns.add(f), removeListener: (_: string, f: any) => fns.delete(f) }) };
  const platform: any = { ConnectTransferAPI: { transferPlayback: async (id: string) => { calls.push(id); }, pullToLocalDevice: async () => { calls.push("local"); } } };
  if (!late) platform.ConnectAPI = api;
  return { platform, api, fns, calls, set: (id: string, x: object) => { api.state = { devices: api.state.devices.map((d: any) => (d.id === id ? { ...d, ...x } : { ...d, ...("isActive" in x && x.isActive ? { isActive: false } : {}) })) }; fns.forEach((f) => f({})); } };
}

test("a device is active only after the client says so", async () => {
  const c = client(), s = new ConnectService(() => c.platform);
  s.init();
  const done = s.transfer("tv");
  assert.equal(s.get().pendingId, "tv");
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(s.get().devices.find((d) => d.id === "tv")!.active, false);
  c.set("tv", { isActive: true });
  assert.equal(await done, "ok");
  assert.equal(s.get().pendingId, "");
  const back = s.transfer("pc");
  c.set("pc", { isActive: true });
  assert.equal(await back, "ok");
  assert.equal(c.calls.join(), "tv,local");
  s.dispose();
  assert.equal(c.fns.size, 0);
});

test("a refused transfer is reported, and a later success clears it", async () => {
  const c = client(), s = new ConnectService(() => c.platform);
  c.platform.ConnectTransferAPI.transferPlayback = async () => { throw new Error("no"); };
  s.init();
  assert.equal(await s.transfer("tv"), "failed");
  assert.equal(s.get().failedId, "tv");
  c.set("tv", { isActive: true });
  assert.equal(s.get().failedId, "");
  s.dispose();
});

test("a newer choice replaces the pending one", async () => {
  const c = client(), s = new ConnectService(() => c.platform);
  s.init();
  c.set("x", {});
  c.api.state.devices.push({ id: "phone", name: "phone", type: "smartphone" });
  const first = s.transfer("tv"), second = s.transfer("phone");
  assert.equal(await first, "replaced");
  assert.equal(s.get().pendingId, "phone");
  s.dispose();
  assert.equal(await second, "replaced");
});

test("an API that appears after start-up is still followed", async () => {
  const c = client(true), s = new ConnectService(() => c.platform);
  s.init();
  c.platform.ConnectAPI = c.api;
  await s.discover();
  let n = 0;
  s.events.on("change", () => n++);
  c.set("tv", { isActive: true });
  assert.equal(n, 1);
  s.dispose();
});

test("reading or listing devices never searches the network, because a search can wake them", () => {
  const c = client();
  let searches = 0;
  c.api.updateListOfDevices = async () => { searches++; };
  const s = new ConnectService(() => c.platform);
  s.init(); s.get(); c.set("tv", {}); s.get();
  assert.equal(searches, 0);
  assert.deepEqual(c.calls, []);
  s.dispose();
});
