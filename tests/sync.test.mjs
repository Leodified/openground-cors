import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { saveFeatures } from "../.next/sync-tests/features.js";
import { flush, loadAll, pendingIds, queuePatch, queueUpsert } from "../.next/sync-tests/sync.js";

// Isolate every test from the browser and the live shared map.
beforeEach(() => {
  const data = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) },
  });
  globalThis.fetch = async () => { throw new Error("Offline"); };
});

test("splits large uploads and keeps any missing acknowledgement for retry", async () => {
  const rows = Array.from({ length: 501 }, (_, i) => ({ id: "point" + i }));
  const sizes = [];
  queueUpsert(rows.map(f => f.id));
  globalThis.fetch = async (_, request) => {
    const ids = JSON.parse(request.body).map(f => f.id);
    sizes.push(ids.length);
    return Response.json({ saved: ids.filter(id => id !== "point3") });
  };
  assert.equal(await flush(rows), false);
  assert.deepEqual(sizes, [500, 1]);
  assert.deepEqual([...pendingIds()], ["point3"]);
});

test("an edit during an upload is sent after the original write", async () => {
  const original = { id: "point1", condition: "Good" };
  const changed = { ...original, condition: "Needs repair" };
  const calls = [];
  queueUpsert([original.id]);
  globalThis.fetch = async (_, request) => {
    calls.push([request.method, JSON.parse(request.body)]);
    if (request.method === "POST") {
      queuePatch(changed.id, changed.condition);
      return Response.json({ saved: [original.id] });
    }
    return Response.json({ updated: changed.id });
  };
  assert.equal(await flush([original]), false);
  assert.equal(await flush([changed]), true);
  assert.deepEqual(calls, [["POST", [original]], ["PATCH", { condition: changed.condition }]]);
});

test("a late refresh preserves a queued local replacement and retries offline writes", async () => {
  const row = { id: "point1", name: "New name" };
  globalThis.fetch = async () => {
    saveFeatures([row]);
    queueUpsert([row.id]);
    return Response.json({ features: [{ ...row, name: "Old name" }] });
  };
  assert.deepEqual(await loadAll(), { status: "shared", features: [row] });
  globalThis.fetch = async () => { throw new Error("Offline"); };
  assert.equal(await flush([row]), false);
  assert.deepEqual(await loadAll(), { status: "offline", features: [row] });
  globalThis.fetch = async () => Response.json({ saved: [row.id] });
  assert.equal(await flush([row]), true);
  assert.equal(pendingIds().size, 0);
});

test("an acknowledgement cannot clear a newer import with the same ID", async () => {
  const row = { id: "point1", name: "First" };
  const newer = { ...row, name: "Second" };
  queueUpsert([row.id]);
  const uploaded = [];
  let next;
  globalThis.fetch = async (_, request) => {
    uploaded.push(JSON.parse(request.body)[0].name);
    if (uploaded.length === 1) {
      queueUpsert([newer.id]);
      next = flush([newer]);
    }
    return Response.json({ saved: [row.id] });
  };
  await flush([row]);
  assert.equal(await next, true);
  assert.deepEqual(uploaded, ["First", "Second"]);
});
