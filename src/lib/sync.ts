import { loadFeatures, saveFeatures, type MappedFeature } from "./features";

export type SyncStatus = "loading" | "shared" | "device" | "offline";

type Pending = { upserts: string[]; deletes: string[]; patches: Record<string, MappedFeature["condition"]> };
const PKEY = "openground.pending.v1";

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
  savePending(p);
}
export function queueDelete(id: string) {
  const p = loadPending();
  p.upserts = p.upserts.filter((x) => x !== id);
  delete p.patches[id];
  p.deletes = [...new Set([...p.deletes, id])];
  savePending(p);
}
export function queuePatch(id: string, condition: MappedFeature["condition"]) {
  const p = loadPending();
  if (!p.upserts.includes(id)) p.patches[id] = condition;
  savePending(p);
}

/** Pushes everything waiting in the queue. Returns true when the queue is empty afterwards. */
export async function flush(all: MappedFeature[]): Promise<boolean> {
  const p = loadPending();
  const byId = new Map(all.map((f) => [f.id, f]));
  try {
    const ups = p.upserts.map((id) => byId.get(id)).filter(Boolean);
    if (ups.length) {
      const r = await fetch("/api/features", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ups) });
      if (!r.ok) return false;
      p.upserts = [];
    }
    for (const id of [...p.deletes]) {
      const r = await fetch(`/api/features/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!r.ok) return false;
      p.deletes = p.deletes.filter((x) => x !== id);
    }
    for (const [id, condition] of Object.entries(p.patches)) {
      const r = await fetch(`/api/features/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ condition }) });
      if (!r.ok && r.status !== 404) return false;
      delete p.patches[id];
    }
    return true;
  } catch {
    return false;
  } finally {
    savePending(p);
  }
}

/** Loads the shared map, keeping anything this device has not uploaded yet. */
export async function loadAll(): Promise<{ features: MappedFeature[]; status: SyncStatus }> {
  const local = loadFeatures();
  try {
    const r = await fetch("/api/features", { cache: "no-store" });
    if (r.status === 503) return { features: local, status: "device" };
    if (!r.ok) return { features: local, status: "offline" };
    const server = ((await r.json()).features ?? []) as MappedFeature[];
    const p = loadPending();
    const have = new Set(server.map((f) => f.id));
    const deleted = new Set(p.deletes);
    const mine = local.filter((f) => p.upserts.includes(f.id) && !have.has(f.id));
    const merged = [...mine, ...server.filter((f) => !deleted.has(f.id))].map((f) =>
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
    return { features: local, status: "offline" };
  }
}
