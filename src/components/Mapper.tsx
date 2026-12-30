"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CATEGORIES, CONDITIONS, featureCentroid, newId, saveFeatures,
  type Category, type Geometry, type MappedFeature,
} from "@/lib/features";
import {
  METHODS, accuracyTier, allStations, estimateAccuracy, formatMetres, nearestStation,
  type Method, type Station,
} from "@/lib/cors";
import { download, parseGeoJSON, parsePos, posToFeatures, toCSV, toGeoJSON } from "@/lib/io";
import { flush, loadAll, pendingIds, queueDelete, queuePatch, queueUpsert, type SyncStatus } from "@/lib/sync";

const MapView = dynamic(() => import("./MapView"), { ssr: false, loading: () => <div className="map map-loading">Loading map</div> });

type Draft = { category: Category; coords: [number, number][]; phoneAccuracy: number | null; samples: number | null };
type Form = { kind: string; name: string; condition: MappedFeature["condition"]; notes: string; method: Method };
type Capture = { n: number; best: number; elapsed: number };

const STATION_KEY = "openground.stations.v1";
const NAME_KEY = "openground.name.v1";
const CAPTURE_SECONDS = 15;

const SYNC_TEXT: Record<SyncStatus, string> = {
  loading: "Connecting to the shared map",
  shared: "Shared map: your team sees what you add",
  device: "Saved on this device only. The shared map is not connected yet",
  offline: "Offline. Changes will upload when you reconnect",
};

export default function Mapper() {
  const [features, setFeatures] = useState<MappedFeature[]>([]);
  const [customStations, setCustomStations] = useState<Station[]>([]);
  const [who, setWho] = useState("");
  const [ready, setReady] = useState(false);
  const [sync, setSync] = useState<SyncStatus>("loading");
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [capture, setCapture] = useState<Capture | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Category | "all">("all");
  const [basemap, setBasemap] = useState<"map" | "satellite">("map");
  const [flyTo, setFlyTo] = useState<{ lat: number; lon: number; zoom: number; key: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const watchRef = useRef<number | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const finishRef = useRef<(() => void) | null>(null);
  const featuresRef = useRef(features);

  const flash = (m: string) => { setMessage(m); setTimeout(() => setMessage(null), 4000); };

  const refresh = useCallback(async () => {
    const { features: list, status } = await loadAll();
    featuresRef.current = list;
    setFeatures(list);
    const failed = status === "shared" && !(await flush(list));
    setSync(failed ? "offline" : status);
    setPending(pendingIds());
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        setCustomStations(JSON.parse(localStorage.getItem(STATION_KEY) ?? "[]"));
        setWho(localStorage.getItem(NAME_KEY) ?? "");
      } catch {}
      refresh().finally(() => setReady(true));
    });
    const onOnline = () => refresh();
    window.addEventListener("online", onOnline);
    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
    };
  }, [refresh]);

  // Pull teammates' changes every 30 s while nothing is being drawn.
  const busy = !!draft || !!form;
  useEffect(() => {
    if (!ready || busy) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 30000);
    return () => clearInterval(t);
  }, [ready, busy, refresh]);

  useEffect(() => { if (ready) try { localStorage.setItem(STATION_KEY, JSON.stringify(customStations)); } catch {} }, [customStations, ready]);
  useEffect(() => { if (ready) try { localStorage.setItem(NAME_KEY, who); } catch {} }, [who, ready]);

  async function push() {
    saveFeatures(featuresRef.current);
    const ok = await flush(featuresRef.current);
    setPending(pendingIds());
    if (!ok && sync === "shared") setSync("offline");
    if (ok && sync === "offline") setSync("shared");
  }

  const stations = useMemo(() => allStations(customStations), [customStations]);
  const selected = features.find((f) => f.id === selectedId) ?? null;
  const shown = features.filter((f) => filter === "all" || f.category === filter);

  function startDraft(category: Category) {
    setSelectedId(null);
    setForm(null);
    setDraft({ category, coords: [], phoneAccuracy: null, samples: null });
  }

  function onMapClick(lon: number, lat: number) {
    if (!draft || form || capture) return;
    const geom = CATEGORIES[draft.category].geom;
    if (geom === "Point") {
      setDraft({ ...draft, coords: [[lon, lat]], phoneAccuracy: null, samples: null });
      openForm(draft.category);
    } else {
      setDraft({ ...draft, coords: [...draft.coords, [lon, lat]] });
    }
  }

  function stopCapture() {
    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    watchRef.current = null;
    timeoutRef.current = null;
    finishRef.current = null;
  }
  useEffect(() => stopCapture, []);

  /** Averages phone readings for up to 15 s, weighting each by how accurate the phone says it is. */
  function captureLocation(event: React.MouseEvent<HTMLButtonElement>) {
    if (!draft) return;
    if (!navigator.geolocation) return flash("This browser can't read your location. Tap the map instead.");
    const readings: { lat: number; lon: number; acc: number }[] = [];
    const t0 = event.timeStamp;
    setCapture({ n: 0, best: NaN, elapsed: 0 });
    const finish = () => {
      if (finishRef.current !== finish) return;
      stopCapture();
      setCapture(null);
      if (!readings.length) return flash("Couldn't get a location fix. Try again outside, or tap the map.");
      const good = readings.filter((r) => r.acc <= Math.min(...readings.map((x) => x.acc)) * 3);
      const w = good.map((r) => 1 / (r.acc * r.acc));
      const sw = w.reduce((a, b) => a + b, 0);
      const lat = good.reduce((s, r, i) => s + r.lat * w[i], 0) / sw;
      const lon = good.reduce((s, r, i) => s + r.lon * w[i], 0) / sw;
      const best = Math.min(...good.map((r) => r.acc));
      const c: [number, number] = [lon, lat];
      const geom = CATEGORIES[draft.category].geom;
      setDraft((d) => d && { ...d, coords: geom === "Point" ? [c] : [...d.coords, c], phoneAccuracy: best, samples: good.length });
      setFlyTo({ lat, lon, zoom: 19, key: Date.now() });
      if (geom === "Point") openForm(draft.category);
    };
    finishRef.current = finish;
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (finishRef.current !== finish || !(pos.coords.accuracy > 0)) return;
        readings.push({ lat: pos.coords.latitude, lon: pos.coords.longitude, acc: pos.coords.accuracy });
        const elapsed = (performance.now() - t0) / 1000;
        setCapture({ n: readings.length, best: Math.min(...readings.map((r) => r.acc)), elapsed });
        if (elapsed >= CAPTURE_SECONDS) finish();
      },
      (err) => {
        if (finishRef.current !== finish) return;
        stopCapture();
        setCapture(null);
        flash(err.code === 1 ? "Location permission was denied. Allow it in the browser, or tap the map." : "Couldn't get a location fix. Try again outside, or tap the map.");
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
    timeoutRef.current = window.setTimeout(finish, (CAPTURE_SECONDS + 3) * 1000);
  }

  function openForm(category: Category) {
    setForm({ kind: CATEGORIES[category].kinds[0], name: "", condition: "Good", notes: "", method: "phone" });
  }

  function finishShape() {
    if (!draft) return;
    const need = CATEGORIES[draft.category].geom === "Polygon" ? 3 : 2;
    if (draft.coords.length < need) return flash(`Add at least ${need} points on the map first.`);
    openForm(draft.category);
  }

  function draftGeometry(d: Draft): Geometry {
    const g = CATEGORIES[d.category].geom;
    if (g === "Point") return { type: "Point", coordinates: d.coords[0] };
    if (g === "LineString") return { type: "LineString", coordinates: d.coords };
    return { type: "Polygon", coordinates: [[...d.coords, d.coords[0]]] };
  }

  const preview = useMemo(() => {
    if (!draft || !form || draft.coords.length === 0) return null;
    const [lon, lat] = featureCentroid(draftGeometry(draft));
    const near = nearestStation(lat, lon, stations);
    const acc = estimateAccuracy(form.method, near ? near.km : null, draft.phoneAccuracy);
    return { near, acc };
  }, [draft, form, stations]);

  async function save() {
    if (!draft || !form || !preview) return;
    const f: MappedFeature = {
      id: newId(),
      category: draft.category,
      kind: form.kind,
      name: form.name.trim() || form.kind,
      condition: form.condition,
      notes: form.notes.trim(),
      geometry: draftGeometry(draft),
      method: form.method,
      accuracyM: preview.acc.metres,
      accuracySource: preview.acc.source + (form.method === "phone" && draft.samples ? `, ${draft.samples} readings averaged` : ""),
      nearestStation: preview.near?.station.code ?? null,
      baselineKm: preview.near ? Math.round(preview.near.km * 10) / 10 : null,
      mappedBy: who.trim() || "Anonymous",
      createdAt: new Date().toISOString(),
      ...(draft.samples ? { samples: draft.samples } : {}),
    };
    const next = [f, ...featuresRef.current];
    featuresRef.current = next;
    setFeatures(next);
    setDraft(null);
    setForm(null);
    setSelectedId(f.id);
    flash(`Saved "${f.name}".`);
    queueUpsert([f.id]);
    await push();
  }

  function cancel() { stopCapture(); setCapture(null); setDraft(null); setForm(null); }

  async function remove(id: string) {
    const f = features.find((x) => x.id === id);
    if (!f || !confirm(`Delete "${f.name}" from the ${sync === "shared" ? "shared map for everyone" : "map"}? This can't be undone.`)) return;
    const next = featuresRef.current.filter((x) => x.id !== id);
    featuresRef.current = next;
    setFeatures(next);
    setSelectedId(null);
    queueDelete(id);
    await push();
  }

  async function updateCondition(id: string, condition: MappedFeature["condition"]) {
    const next = featuresRef.current.map((x) => (x.id === id ? { ...x, condition } : x));
    featuresRef.current = next;
    setFeatures(next);
    queuePatch(id, condition);
    await push();
  }

  async function onImport(file: File) {
    const text = await file.text();
    try {
      let added = /\.pos$/i.test(file.name) ? posToFeatures(parsePos(text), file.name, who || "Anonymous") : parseGeoJSON(text, file.name, who || "Anonymous");
      added = added.map((f) => {
        if (f.nearestStation) return f;
        const [lon, lat] = featureCentroid(f.geometry);
        const near = nearestStation(lat, lon, stations);
        return { ...f, nearestStation: near?.station.code ?? null, baselineKm: near ? Math.round(near.km * 10) / 10 : null };
      });
      if (added.length === 0) return flash(`No usable features found in ${file.name}.`);
      const imported = new Map(added.map((f) => [f.id, f]));
      const next = [...imported.values(), ...featuresRef.current.filter((f) => !imported.has(f.id))];
      featuresRef.current = next;
      setFeatures(next);
      const [lon, lat] = featureCentroid(added[0].geometry);
      setFlyTo({ lat, lon, zoom: 17, key: Date.now() });
      flash(`Imported ${added.length} feature${added.length === 1 ? "" : "s"} from ${file.name}.`);
      queueUpsert(added.map((f) => f.id));
      await push();
    } catch {
      flash(`Couldn't read ${file.name}. Use an RTKLIB .pos file (lat/lon format) or GeoJSON.`);
    }
  }

  function addStation(code: string, lat: number, lon: number) {
    if (!code || !isFinite(lat) || !isFinite(lon)) return flash("Enter a station code, latitude and longitude.");
    setCustomStations((s) => [...s.filter((x) => x.code !== code.toUpperCase()), { code: code.toUpperCase(), name: code.toUpperCase(), lat, lon, custom: true }]);
    setFlyTo({ lat, lon, zoom: 11, key: Date.now() });
    flash(`Added CORS station ${code.toUpperCase()}.`);
  }

  const counts = (Object.keys(CATEGORIES) as Category[]).map((c) => [c, features.filter((f) => f.category === c).length] as const);
  const drawingNow = !!draft && !form;
  const people = new Set(features.map((f) => f.mappedBy)).size;

  return (
    <div className="app">
      <aside className="panel" aria-label="Mapping panel">
        {message && <p className="flash" role="status">{message}</p>}
        <div className={`sync ${sync === "offline" ? "offline" : sync === "device" ? "error" : ""}`} role="status">
          <i aria-hidden="true" />
          <span>{SYNC_TEXT[sync]}{pending.size > 0 && sync !== "device" ? `, ${pending.size} waiting to upload` : ""}</span>
        </div>

        {!draft && !selected && (
          <>
            <section className="block">
              <label className="field">
                <span>Your name</span>
                <input value={who} onChange={(e) => setWho(e.target.value)} placeholder="Shown on everything you map" />
              </label>
            </section>

            <section className="block">
              <h2>Map something</h2>
              <div className="add-grid">
                {(Object.keys(CATEGORIES) as Category[]).map((c) => (
                  <button key={c} className="add-btn" onClick={() => startDraft(c)} style={{ ["--cat" as string]: CATEGORIES[c].color }}>
                    <span className={`glyph glyph-${CATEGORIES[c].geom}`} aria-hidden="true" />
                    <span>
                      <strong>{CATEGORIES[c].label}</strong>
                      <small>{CATEGORIES[c].geom === "Point" ? "Drop a point" : CATEGORIES[c].geom === "LineString" ? "Trace a line" : "Outline an area"}</small>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section className="block">
              <div className="row-between">
                <h2>On the map</h2>
                <span className="muted">{features.length} feature{features.length === 1 ? "" : "s"}{people > 1 ? ` by ${people} people` : ""}</span>
              </div>
              <div className="filters" role="group" aria-label="Filter by category">
                <button aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All</button>
                {counts.map(([c, n]) => (
                  <button key={c} aria-pressed={filter === c} onClick={() => setFilter(c)}>
                    <i style={{ background: CATEGORIES[c].color }} />{CATEGORIES[c].label.split(" ")[0]} {n}
                  </button>
                ))}
              </div>
              {shown.length === 0 ? (
                <p className="empty">{ready ? "Nothing here yet. Pick a category above, then tap the map or use your location." : "Loading the map."}</p>
              ) : (
                <ul className="list">
                  {shown.map((f) => {
                    const t = accuracyTier(f.accuracyM);
                    return (
                      <li key={f.id}>
                        <button onClick={() => { setSelectedId(f.id); const [lon, lat] = featureCentroid(f.geometry); setFlyTo({ lat, lon, zoom: 18, key: Date.now() }); }}>
                          <i style={{ background: CATEGORIES[f.category].color }} />
                          <span className="grow">
                            <strong>{f.name}</strong>
                            <small>{f.kind}{f.condition !== "Good" && f.condition !== "Unknown" ? `, ${f.condition.toLowerCase()}` : ""}, by {f.mappedBy}</small>
                            {pending.has(f.id) && <span className="pending">Waiting to upload</span>}
                          </span>
                          <span className={`acc acc-${t.id}`}>±{formatMetres(f.accuracyM)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="block">
              <h2>Files</h2>
              <div className="btn-row">
                <button className="btn" disabled={!features.length} onClick={() => download("openground-features.geojson", JSON.stringify(toGeoJSON(features), null, 1), "application/geo+json")}>Export GeoJSON</button>
                <button className="btn" disabled={!features.length} onClick={() => download("openground-features.csv", toCSV(features), "text/csv")}>Export CSV</button>
                <label className="btn">
                  Import file
                  <input type="file" accept=".pos,.geojson,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ""; }} />
                </label>
              </div>
              <p className="hint">Import takes RTKLIB .pos files (lat/lon output) from CORS processing, or GeoJSON.</p>
            </section>

            <StationAdder onAdd={addStation} custom={customStations} onRemove={(c) => setCustomStations((s) => s.filter((x) => x.code !== c))} />
          </>
        )}

        {drawingNow && draft && (
          <section className="block">
            <h2>New {CATEGORIES[draft.category].label.toLowerCase()}</h2>
            <p className="instruction">
              {CATEGORIES[draft.category].geom === "Point"
                ? "Stand right at it and use your location, or tap the map where it is."
                : CATEGORIES[draft.category].geom === "LineString"
                  ? "Tap along the road, point by point, or walk it and add your location at each bend."
                  : "Tap each corner of the area, or walk the boundary and add your location at each corner."}
            </p>
            {capture ? (
              <div className="capture" role="status">
                <strong>Averaging your location.</strong> Hold the phone still.
                <div className="muted">{capture.n} reading{capture.n === 1 ? "" : "s"}{isFinite(capture.best) ? `, best ±${formatMetres(capture.best)}` : ""}</div>
                <div className="capture-bar"><span style={{ width: `${Math.min(100, (capture.elapsed / CAPTURE_SECONDS) * 100)}%` }} /></div>
              </div>
            ) : (
              CATEGORIES[draft.category].geom !== "Point" && <p className="muted">{draft.coords.length} point{draft.coords.length === 1 ? "" : "s"} added</p>
            )}
            <div className="btn-row">
              {!capture && <button className="btn btn-primary" onClick={captureLocation}>{CATEGORIES[draft.category].geom === "Point" ? "Use my location" : "Add my location"}</button>}
              {capture && <button className="btn" onClick={() => finishRef.current?.()}>Use readings so far</button>}
              {CATEGORIES[draft.category].geom !== "Point" && !capture && (
                <>
                  <button className="btn" disabled={!draft.coords.length} onClick={() => setDraft({ ...draft, coords: draft.coords.slice(0, -1) })}>Undo point</button>
                  <button className="btn" onClick={finishShape}>Finish shape</button>
                </>
              )}
              <button className="btn btn-quiet" onClick={cancel}>Cancel</button>
            </div>
          </section>
        )}

        {form && draft && preview && (
          <section className="block">
            <h2>Describe it</h2>
            <label className="field"><span>Type</span>
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                {CATEGORIES[draft.category].kinds.map((k) => <option key={k}>{k}</option>)}
              </select>
            </label>
            <label className="field"><span>Name or landmark</span>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={`e.g. ${form.kind} near main gate`} />
            </label>
            <label className="field"><span>Condition</span>
              <select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value as Form["condition"] })}>
                {CONDITIONS.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label className="field"><span>Notes</span>
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </label>
            <label className="field"><span>How was the position measured?</span>
              <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as Method })}>
                {METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              <small>{METHODS.find((m) => m.id === form.method)?.help}</small>
              {form.method !== "phone" && <small>Choosing a method estimates accuracy only. Import an RTKLIB .pos file to use corrected coordinates.</small>}
            </label>
            <AccuracyCard metres={preview.acc.metres} source={preview.acc.source + (form.method === "phone" && draft.samples ? `, ${draft.samples} readings averaged` : "")} near={preview.near} />
            <div className="btn-row">
              <button className="btn btn-primary" onClick={save}>Save feature</button>
              <button className="btn btn-quiet" onClick={cancel}>Cancel</button>
            </div>
          </section>
        )}

        {selected && !draft && (
          <section className="block">
            <button className="back" onClick={() => setSelectedId(null)}>Back to list</button>
            <h2 className="title-with-dot"><i style={{ background: CATEGORIES[selected.category].color }} />{selected.name}</h2>
            <dl className="facts">
              <dt>Type</dt><dd>{selected.kind}</dd>
              <dt>Condition</dt>
              <dd>
                <select value={selected.condition} onChange={(e) => updateCondition(selected.id, e.target.value as MappedFeature["condition"])}>
                  {CONDITIONS.map((c) => <option key={c}>{c}</option>)}
                </select>
              </dd>
              <dt>Position method</dt><dd>{METHODS.find((m) => m.id === selected.method)?.label}</dd>
              <dt>Mapped by</dt><dd>{selected.mappedBy}</dd>
              <dt>Mapped on</dt><dd>{new Date(selected.createdAt).toLocaleString()}</dd>
              {selected.importedFrom && (<><dt>Imported from</dt><dd>{selected.importedFrom}</dd></>)}
              {selected.notes && (<><dt>Notes</dt><dd>{selected.notes}</dd></>)}
            </dl>
            <AccuracyCard
              metres={selected.accuracyM}
              source={selected.accuracySource}
              near={selected.nearestStation ? { station: stations.find((s) => s.code === selected.nearestStation) ?? { code: selected.nearestStation, name: selected.nearestStation, lat: 0, lon: 0 }, km: selected.baselineKm ?? NaN } : null}
            />
            <div className="btn-row">
              <button className="btn btn-danger" onClick={() => remove(selected.id)}>Delete</button>
            </div>
          </section>
        )}
      </aside>

      <main className="map-wrap">
        <MapView
          features={features}
          stations={stations}
          selectedId={selectedId}
          draft={draft?.coords ?? []}
          draftColor={draft ? CATEGORIES[draft.category].color : "#000"}
          drawing={drawingNow}
          onMapClick={onMapClick}
          onSelect={(id) => { cancel(); setSelectedId(id); }}
          flyTo={flyTo}
          basemap={basemap}
        />
        <div className="map-tools">
          <div className="seg layer-toggle" role="group" aria-label="Base map">
            <button aria-pressed={basemap === "map"} onClick={() => setBasemap("map")}>Map</button>
            <button aria-pressed={basemap === "satellite"} onClick={() => setBasemap("satellite")}>Satellite</button>
          </div>
          <div className="legend" aria-hidden="true">
            <span><svg width="12" height="11" viewBox="0 0 18 16"><path d="M9 1 L17 15 H1 Z" fill="#fff" stroke="#15307a" strokeWidth="2" /></svg> CORS station</span>
            <span><i className="ring" /> Position uncertainty, true to scale</span>
          </div>
        </div>
      </main>
    </div>
  );
}

/** The ring shrinks with accuracy on a log scale: 10 m fills it, 1 cm is a speck. */
function AccuracyCard({ metres, source, near }: { metres: number; source: string; near: { station: Station; km: number } | null }) {
  const t = accuracyTier(metres);
  const r = isFinite(metres) ? Math.max(3, Math.min(25, 25 * ((Math.log10(Math.max(metres, 0.01)) + 2) / 3))) : 25;
  return (
    <div className="acc-card">
      <svg className="acc-ring" viewBox="0 0 54 54" aria-hidden="true">
        <circle className="r" cx="27" cy="27" r={r} />
        <circle className="d" cx="27" cy="27" r="2.5" />
      </svg>
      <div>
        <div className="acc-figure">±{formatMetres(metres)}</div>
        <strong className={`acc-${t.id}`}>{t.label}</strong>
        <p>
          Estimated horizontal accuracy, from {source}.
          {near && isFinite(near.km) && <> Nearest CORS station: {near.station.code}, {near.km.toFixed(1)} km away.</>}
          {near && near.km > 250 && <> That is far for correction. Add a CORS station closer to you at the bottom of the list.</>}
        </p>
      </div>
    </div>
  );
}

function StationAdder({ onAdd, custom, onRemove }: { onAdd: (code: string, lat: number, lon: number) => void; custom: Station[]; onRemove: (code: string) => void }) {
  const [code, setCode] = useState("");
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  return (
    <details className="block">
      <summary>CORS stations</summary>
      <p className="hint">The map shows the 15 Survey of India stations in the hackathon dataset. Add the station you process your data against so accuracy is worked out from the right distance.</p>
      <div className="station-form">
        <input aria-label="Station code" placeholder="Code" value={code} onChange={(e) => setCode(e.target.value)} />
        <input aria-label="Latitude" placeholder="Latitude" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} />
        <input aria-label="Longitude" placeholder="Longitude" inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)} />
        <button className="btn" onClick={() => { onAdd(code.trim(), parseFloat(lat), parseFloat(lon)); setCode(""); setLat(""); setLon(""); }}>Add station</button>
      </div>
      {custom.length > 0 && (
        <ul className="plain">
          {custom.map((s) => (
            <li key={s.code}>{s.code} ({s.lat.toFixed(4)}, {s.lon.toFixed(4)}) <button className="link" onClick={() => onRemove(s.code)}>Remove</button></li>
          ))}
        </ul>
      )}
    </details>
  );
}
