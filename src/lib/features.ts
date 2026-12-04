import type { Method } from "./cors";

export type Category = "road" | "park" | "utility";
export type Geometry =
  | { type: "Point"; coordinates: [number, number] }
  | { type: "LineString"; coordinates: [number, number][] }
  | { type: "Polygon"; coordinates: [number, number][][] };

export const CATEGORIES: Record<Category, { label: string; color: string; geom: Geometry["type"]; kinds: string[] }> = {
  road: {
    label: "Road",
    color: "#d4352a",
    geom: "LineString",
    kinds: ["Road", "Footpath", "Pothole", "Speed breaker", "Bus stop", "Damaged section"],
  },
  park: {
    label: "Park or open space",
    color: "#1f8a4c",
    geom: "Polygon",
    kinds: ["Park", "Playground", "Garden", "Open ground", "Tree"],
  },
  utility: {
    label: "Utility",
    color: "#2456c8",
    geom: "Point",
    kinds: ["Streetlight", "Water tap", "Water pipeline", "Drain or manhole", "Electric pole", "Transformer", "Dustbin", "Toilet"],
  },
};

export const CONDITIONS = ["Good", "Needs repair", "Not working", "Unknown"] as const;

export type MappedFeature = {
  id: string;
  category: Category;
  kind: string;
  name: string;
  condition: (typeof CONDITIONS)[number];
  notes: string;
  geometry: Geometry;
  method: Method;
  accuracyM: number;
  accuracySource: string;
  nearestStation: string | null;
  baselineKm: number | null;
  mappedBy: string;
  createdAt: string;
  importedFrom?: string;
  samples?: number;
};

const KEY = "openground.features.v1";

export function loadFeatures(): MappedFeature[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as MappedFeature[]) : [];
  } catch {
    return [];
  }
}

export function saveFeatures(list: MappedFeature[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked: keep working in memory */
  }
}

export function featureCentroid(g: Geometry): [number, number] {
  const pts = g.type === "Point" ? [g.coordinates] : g.type === "LineString" ? g.coordinates : g.coordinates[0];
  const lon = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return [lon, lat];
}

export function newId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
