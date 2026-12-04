import { STATIONS } from "./corsData";

export type Station = { code: string; name: string; lat: number; lon: number; h?: number; custom?: boolean };

export type Method = "phone" | "dgnss" | "kinematic" | "static" | "rtk_fixed";

export const METHODS: { id: Method; label: string; help: string }[] = [
  { id: "phone", label: "Phone GPS only", help: "Position straight from the phone, no CORS correction." },
  { id: "dgnss", label: "CORS code correction (DGNSS)", help: "Phone or receiver data corrected with a CORS station's code observations." },
  { id: "kinematic", label: "CORS carrier phase (PPK)", help: "Carrier phase processed afterwards against a CORS station. Measured on survey receivers; a phone will be less accurate, so import its RTKLIB .pos file instead when you can." },
  { id: "rtk_fixed", label: "CORS carrier phase, fixed (RTK/PPK)", help: "Ambiguities fixed. Nominal value from receiver specifications, not yet measured in our study." },
  { id: "static", label: "CORS static occupation", help: "Antenna held still on the point for a long session, processed against CORS." },
];

// Horizontal RMS error model: a + b * distance_km (metres).
// Fitted on our study of 12 Survey of India CORS baselines (37 to 241 km), base DEHD, 1 Jul 2026.
// DGNSS: RTKLIB code differential. Carrier phase and static: improved processing (GPS, Galileo, BeiDou, QZSS,
// estimated slant ionosphere and zenith troposphere). These are survey receivers; phones will be noisier.
// JOSH excluded: its recorded coordinates are about 1.3 m off (checked from two bases).
const MODEL: Record<Exclude<Method, "phone">, { a: number; b: number; source: "measured" | "nominal" }> = {
  dgnss: { a: 0.201, b: 0.00231, source: "measured" },
  kinematic: { a: 0.0315, b: 0.00004, source: "measured" },
  static: { a: 0.0198, b: 0.000045, source: "measured" },
  rtk_fixed: { a: 0.01, b: 0.001, source: "nominal" },
};

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371.0088;
  const toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(lat2 - lat1);
  const dLon = toR(lon2 - lon1);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function allStations(custom: Station[]): Station[] {
  return [...(STATIONS as unknown as Station[]), ...custom];
}

export function nearestStation(lat: number, lon: number, stations: Station[]) {
  let best: { station: Station; km: number } | null = null;
  for (const s of stations) {
    const km = haversineKm(lat, lon, s.lat, s.lon);
    if (!best || km < best.km) best = { station: s, km };
  }
  return best;
}

/** Estimated horizontal accuracy in metres. phoneAccuracy is what the browser or phone reported. */
export function estimateAccuracy(method: Method, baselineKm: number | null, phoneAccuracy?: number | null) {
  if (method === "phone") {
    return { metres: phoneAccuracy ?? 5, source: phoneAccuracy ? "reported by phone" : "typical phone value" };
  }
  const m = MODEL[method];
  if (baselineKm === null) return { metres: NaN, source: "no CORS station" };
  return {
    metres: m.a + m.b * baselineKm,
    source: m.source === "measured" ? "our CORS study on survey receivers" : "receiver nominal spec",
  };
}

export function accuracyTier(metres: number): { id: "cm" | "dm" | "m"; label: string } {
  if (!isFinite(metres)) return { id: "m", label: "Unknown" };
  if (metres < 0.1) return { id: "cm", label: "Survey grade" };
  if (metres < 1) return { id: "dm", label: "Mapping grade" };
  return { id: "m", label: "Navigation grade" };
}

export function formatMetres(m: number) {
  if (!isFinite(m)) return "unknown";
  if (m < 1) return `${(m * 100).toFixed(m < 0.1 ? 1 : 0)} cm`;
  return `${m.toFixed(1)} m`;
}
