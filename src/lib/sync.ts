import { loadFeatures, saveFeatures, type MappedFeature } from "./features";

export type SyncStatus = "loading" | "shared" | "device" | "offline";

type Pending = { upserts: string[]; deletes: string[]; patches: Record<string, MappedFeature["condition"]> };
const PKEY = "openground.pending.v1";

// An import can replace an ID while an earlier version is still uploading.
let revision = 0;
const requeued = new Map<string, number>();

// Keep a refresh from racing an upload. Local edits still happen immediately.
let tail = Promise.resolve();
function inOrder<T>(work: () => Promise<T>): Promise<T> {
  const result = tail.then(work);
  tail = result.then(() => {}, () => {});
  return result;
}

function loadPending(): Pending {
  try {
    const p = JSON.parse(localStorage.getItem(PKEY) ?? "null");
    if (p && Array.isArray(p.upserts)) return { upserts: p.upserts, deletes: p.deletes ?? [], patches: p.patches ?? {} };
  } catch {}
  return { upserts: [], deletes: [], patches: {} };
}
function savePending(p: Pending) {
  try { localStorage.setItem(PKEY, JSON.stringify(p)); } catch {}
}

export function pendingIds(): Set<string> {
  return new Set(loadPending().upserts);
}

export function queueUpsert(ids: string[]) {
  const p = loadPending();
  p.upserts = [...new Set([...p.upserts, ...ids])];
  const incoming = new Set(ids);
  p.deletes = p.deletes.filter((id) => !incoming.has(id));
  for (const id of ids) {
    requeued.set(id, ++revision);
    delete p.patches[id];
  }
  savePending(p);
}
export function queueDelete(id: string) {
  const p = loadPending();
  requeued.delete(id);
  p.upserts = p.upserts.filter((x) => x !== id);
  delete p.patches[id];
  p.deletes = [...new Set([...p.deletes, id])];
  savePending(p);
}
export function queuePatch(id: string, condition: MappedFeature["condition"]) {
  const p = loadPending();
  p.patches[id] = condition;
  savePending(p);
}

/** Pushes everything waiting in the queue. Returns true when the queue is empty afterwards. */
export function flush(all: MappedFeature[]): Promise<boolean> {
  const snapshot = revision;
  return inOrder(() => upload(all, snapshot));
}

async function upload(all: MappedFeature[], snapshot: number): Promise<boolean> {
  const p = loadPending();
  const byId = new Map(all.map((f) => [f.id, f]));
  try {
    // The API accepts at most 500 per request and may reject individual features.
    for (let i = 0; i < p.upserts.length; i += 500) {
      const ups = p.upserts.slice(i, i + 500)
        .filter((id) => (requeued.get(id) ?? 0) <= snapshot)
        .map((id) => byId.get(id)).filter((f) => f !== undefined);
      if (!ups.length) continue;
      const r = await fetch("/api/features", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ups) });
      if (r.status === 400) continue;
      if (!r.ok) return false;
      const saved = new Set<string>((await r.json()).saved);
      const current = loadPending();
      current.upserts = current.upserts.filter((id) => {
        if (!saved.has(id) || (requeued.get(id) ?? 0) > snapshot) return true;
        requeued.delete(id);
        return false;
      });
      savePending(current);
    }
    for (const id of [...p.deletes]) {
      const r = await fetch(`/api/features/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!r.ok) return false;
      const current = loadPending();
      current.deletes = current.deletes.filter((x) => x !== id);
      savePending(current);
    }
    for (const [id, condition] of Object.entries(p.patches)) {
      const r = await fetch(`/api/features/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ condition }) });
      if (!r.ok && r.status !== 404) return false;
      const current = loadPending();
      if (current.patches[id] === condition) delete current.patches[id];
      savePending(current);
    }
    const remaining = loadPending();
    return !remaining.upserts.length && !remaining.deletes.length && !Object.keys(remaining.patches).length;
  } catch {
    return false;
  }
}

/** Loads the shared map, keeping anything this device has not uploaded yet. */
export function loadAll() {
  return inOrder(readShared);
}

async function readShared(): Promise<{ features: MappedFeature[]; status: SyncStatus }> {
  try {
    const r = await fetch("/api/features", { cache: "no-store" });
    if (r.status === 503) return { features: loadFeatures(), status: "device" };
    if (!r.ok) return { features: loadFeatures(), status: "offline" };
    const server = (await r.json()).features as MappedFeature[];
    if (!Array.isArray(server)) throw new Error("Missing feature list");
    const local = loadFeatures();
    const p = loadPending();
    const have = new Set(server.map((f) => f.id));
    const deleted = new Set(p.deletes);
    const queued = new Set(p.upserts);
    const mine = local.filter((f) => queued.has(f.id));
    const merged = [...mine, ...server.filter((f) => !deleted.has(f.id) && !queued.has(f.id))].map((f) =>
      p.patches[f.id] ? { ...f, condition: p.patches[f.id] } : f,
    );
    // First run on a device that mapped before the shared map existed: upload its features.
    const legacy = local.filter((f) => !have.has(f.id) && !p.upserts.includes(f.id) && !deleted.has(f.id) && !localStorage.getItem("openground.migrated.v1"));
    if (legacy.length) {
      queueUpsert(legacy.map((f) => f.id));
      merged.unshift(...legacy);
    }
    try { localStorage.setItem("openground.migrated.v1", "1"); } catch {}
    saveFeatures(merged);
    return { features: merged, status: "shared" };
  } catch {
    return { features: loadFeatures(), status: "offline" };
  }
}
