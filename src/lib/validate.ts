import { CATEGORIES, CONDITIONS, type MappedFeature } from "./features";

const METHODS = ["phone", "dgnss", "kinematic", "static", "rtk_fixed"];
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : null);
const okPt = (p: unknown) =>
  Array.isArray(p) && p.length >= 2 && typeof p[0] === "number" && typeof p[1] === "number" && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;

/** Returns a cleaned feature, or null if the input is not a usable feature. */
export function cleanFeature(input: unknown): MappedFeature | null {
  if (!input || typeof input !== "object") return null;
  const f = input as Record<string, unknown>;
  const id = str(f.id, 40);
  if (!/^[a-z0-9]{6,40}$/i.test(id)) return null;
  const category = f.category as MappedFeature["category"];
  if (!(category in CATEGORIES)) return null;
  const g = f.geometry as MappedFeature["geometry"] | undefined;
  if (!g || typeof g !== "object") return null;
  let geometry: MappedFeature["geometry"];
  if (g.type === "Point" && okPt(g.coordinates)) geometry = { type: "Point", coordinates: [g.coordinates[0], g.coordinates[1]] };
  else if (g.type === "LineString" && Array.isArray(g.coordinates) && g.coordinates.length >= 2 && g.coordinates.length <= 500 && g.coordinates.every(okPt))
    geometry = { type: "LineString", coordinates: g.coordinates.map((p) => [p[0], p[1]] as [number, number]) };
  else if (g.type === "Polygon" && Array.isArray(g.coordinates?.[0]) && g.coordinates[0].length >= 4 && g.coordinates[0].length <= 500 && g.coordinates[0].every(okPt))
    geometry = { type: "Polygon", coordinates: [g.coordinates[0].map((p) => [p[0], p[1]] as [number, number])] };
  else return null;
  const condition = CONDITIONS.includes(f.condition as (typeof CONDITIONS)[number]) ? (f.condition as MappedFeature["condition"]) : "Unknown";
  const method = METHODS.includes(f.method as string) ? (f.method as MappedFeature["method"]) : "phone";
  const accuracyM = num(f.accuracyM);
  return {
    id,
    category,
    kind: str(f.kind, 60) || CATEGORIES[category].kinds[0],
    name: str(f.name, 120) || "Unnamed",
    condition,
    notes: str(f.notes, 1000),
    geometry,
    method,
    accuracyM: accuracyM !== null && accuracyM >= 0 && accuracyM < 1e5 ? accuracyM : 5,
    accuracySource: str(f.accuracySource, 80),
    nearestStation: str(f.nearestStation, 12) || null,
    baselineKm: num(f.baselineKm),
    mappedBy: str(f.mappedBy, 60) || "Anonymous",
    createdAt: str(f.createdAt, 40) || new Date().toISOString(),
    ...(f.importedFrom ? { importedFrom: str(f.importedFrom, 120) } : {}),
    ...(num(f.samples) !== null ? { samples: num(f.samples) as number } : {}),
  };
}
