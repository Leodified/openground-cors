import { CATEGORIES, featureCentroid, newId, type MappedFeature } from "./features";
import type { Method } from "./cors";

export function toGeoJSON(list: MappedFeature[]) {
  return {
    type: "FeatureCollection",
    crs: { type: "name", properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" } },
    features: list.map((f) => {
      const { geometry, ...props } = f;
      return { type: "Feature", geometry, properties: props };
    }),
  };
}

export function toCSV(list: MappedFeature[]) {
  const head = ["id", "category", "kind", "name", "condition", "lat", "lon", "geometry_type", "method", "accuracy_m", "accuracy_source", "nearest_cors", "baseline_km", "mapped_by", "created_at", "notes"];
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = list.map((f) => {
    const [lon, lat] = featureCentroid(f.geometry);
    return [f.id, f.category, f.kind, f.name, f.condition, lat.toFixed(8), lon.toFixed(8), f.geometry.type, f.method, f.accuracyM.toFixed(3), f.accuracySource, f.nearestStation, f.baselineKm?.toFixed(1), f.mappedBy, f.createdAt, f.notes].map(esc).join(",");
  });
  return [head.join(","), ...rows].join("\n");
}

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// RTKLIB solution quality flags
const Q_METHOD: Record<number, Method> = { 1: "rtk_fixed", 2: "kinematic", 4: "dgnss", 5: "phone", 6: "kinematic" };
const Q_LABEL: Record<number, string> = { 1: "fixed", 2: "float", 3: "SBAS", 4: "DGNSS", 5: "single", 6: "PPP" };

export type PosPoint = { lat: number; lon: number; h: number; q: number; sdn: number; sde: number; time: string };

/** Parses an RTKLIB .pos file written in lat/lon/height format (degrees). */
export function parsePos(text: string): PosPoint[] {
  const out: PosPoint[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith("%")) continue;
    const p = line.trim().split(/\s+/);
    // Either "YYYY/MM/DD HH:MM:SS lat lon h Q ns sdn sde ..." or "week tow lat lon h Q ns sdn sde ..."
    const lat = parseFloat(p[2]);
    const lon = parseFloat(p[3]);
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    out.push({ lat, lon, h: parseFloat(p[4]), q: parseInt(p[5]), sdn: parseFloat(p[7]), sde: parseFloat(p[8]), time: `${p[0]} ${p[1]}` });
  }
  return out;
}

/** Turns a .pos track into one mapped point per stop: averages consecutive epochs within 1 m of each other. */
export function posToFeatures(points: PosPoint[], fileName: string, mappedBy: string): MappedFeature[] {
  const groups: PosPoint[][] = [];
  for (const pt of points) {
    const g = groups[groups.length - 1];
    const close = g && Math.hypot((pt.lat - g[0].lat) * 111320, (pt.lon - g[0].lon) * 111320 * Math.cos((pt.lat * Math.PI) / 180)) < 1;
    if (close) g.push(pt);
    else groups.push([pt]);
  }
  return groups
    .filter((g) => g.length >= 3)
    .map((g, i) => {
      const lat = g.reduce((s, p) => s + p.lat, 0) / g.length;
      const lon = g.reduce((s, p) => s + p.lon, 0) / g.length;
      const best = Math.min(...g.map((p) => p.q));
      const sd = Math.sqrt(g.reduce((s, p) => s + p.sdn ** 2 + p.sde ** 2, 0) / g.length) / Math.sqrt(g.length);
      return {
        id: newId(),
        category: "utility",
        kind: CATEGORIES.utility.kinds[0],
        name: `Imported point ${i + 1}`,
        condition: "Unknown",
        notes: `${g.length} epochs, RTKLIB quality: ${Q_LABEL[best] ?? best}`,
        geometry: { type: "Point", coordinates: [lon, lat] },
        method: Q_METHOD[best] ?? "phone",
        accuracyM: isFinite(sd) && sd > 0 ? sd : 1,
        accuracySource: "RTKLIB solution",
        nearestStation: null,
        baselineKm: null,
        mappedBy,
        createdAt: new Date().toISOString(),
        importedFrom: fileName,
      } satisfies MappedFeature;
    });
}

export function parseGeoJSON(text: string, fileName: string, mappedBy: string): MappedFeature[] {
  const gj = JSON.parse(text);
  const feats = gj.type === "FeatureCollection" ? gj.features : [gj];
  return feats
    .filter((f: { geometry?: { type?: string } }) => ["Point", "LineString", "Polygon"].includes(f.geometry?.type ?? ""))
    .map((f: { geometry: MappedFeature["geometry"]; properties?: Partial<MappedFeature> }) => {
      const p = f.properties ?? {};
      const category = p.category && p.category in CATEGORIES ? p.category : f.geometry.type === "Point" ? "utility" : f.geometry.type === "LineString" ? "road" : "park";
      return {
        id: typeof p.id === "string" && /^[a-z0-9]{6,40}$/i.test(p.id) ? p.id : newId(),
        category,
        kind: p.kind ?? CATEGORIES[category].kinds[0],
        name: p.name ?? "Imported feature",
        condition: p.condition ?? "Unknown",
        notes: p.notes ?? "",
        geometry: f.geometry,
        method: p.method ?? "phone",
        accuracyM: typeof p.accuracyM === "number" ? p.accuracyM : 5,
        accuracySource: p.accuracySource ?? "imported",
        nearestStation: p.nearestStation ?? null,
        baselineKm: p.baselineKm ?? null,
        mappedBy: p.mappedBy ?? mappedBy,
        createdAt: p.createdAt ?? new Date().toISOString(),
        importedFrom: fileName,
      } as MappedFeature;
    });
}
