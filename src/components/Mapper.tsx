"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import {
  CATEGORIES, CONDITIONS, featureCentroid, loadFeatures, newId, saveFeatures,
  type Category, type Geometry, type MappedFeature,
} from "@/lib/features";
import {
  METHODS, accuracyTier, allStations, estimateAccuracy, formatMetres, nearestStation,
  type Method, type Station,
} from "@/lib/cors";
import { download, parseGeoJSON, parsePos, posToFeatures, toCSV, toGeoJSON } from "@/lib/io";

const MapView = dynamic(() => import("./MapView"), { ssr: false, loading: () => <div className="map map-loading">Loading map</div> });

type Draft = {
  category: Category;
  coords: [number, number][];
  phoneAccuracy: number | null;
};

type Form = { kind: string; name: string; condition: MappedFeature["condition"]; notes: string; method: Method };

const STATION_KEY = "openground.stations.v1";
const NAME_KEY = "openground.name.v1";

export default function Mapper() {
  const [features, setFeatures] = useState<MappedFeature[]>([]);
  const [customStations, setCustomStations] = useState<Station[]>([]);
  const [who, setWho] = useState("");
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Category | "all">("all");
  const [flyTo, setFlyTo] = useState<{ lat: number; lon: number; zoom: number; key: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setFeatures(loadFeatures());
    try {
      setCustomStations(JSON.parse(localStorage.getItem(STATION_KEY) ?? "[]"));
      setWho(localStorage.getItem(NAME_KEY) ?? "");
    } catch {}
    setReady(true);
  }, []);
  useEffect(() => { if (ready) saveFeatures(features); }, [features, ready]);
  useEffect(() => { if (ready) try { localStorage.setItem(STATION_KEY, JSON.stringify(customStations)); } catch {} }, [customStations, ready]);
  useEffect(() => { if (ready) try { localStorage.setItem(NAME_KEY, who); } catch {} }, [who, ready]);

  const stations = useMemo(() => allStations(customStations), [customStations]);
  const selected = features.find((f) => f.id === selectedId) ?? null;
  const shown = features.filter((f) => filter === "all" || f.category === filter);

  const flash = (m: string) => { setMessage(m); setTimeout(() => setMessage(null), 4000); };

  function startDraft(category: Category) {
    setSelectedId(null);
    setForm(null);
    setDraft({ category, coords: [], phoneAccuracy: null });
  }

  function onMapClick(lon: number, lat: number) {
    if (!draft || form) return;
    const geom = CATEGORIES[draft.category].geom;
    if (geom === "Point") {
      setDraft({ ...draft, coords: [[lon, lat]] });
      openForm(draft.category);
    } else {
      setDraft({ ...draft, coords: [...draft.coords, [lon, lat]] });
    }
  }

  function useMyLocation() {
    if (!draft) return;
    if (!navigator.geolocation) return flash("This browser can't read your location. Tap the map instead.");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const c: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        const geom = CATEGORIES[draft.category].geom;
        setDraft({ ...draft, coords: geom === "Point" ? [c] : [...draft.coords, c], phoneAccuracy: pos.coords.accuracy });
        setFlyTo({ lat: c[1], lon: c[0], zoom: 18, key: Date.now() });
        if (geom === "Point") openForm(draft.category);
      },
      (err) => flash(err.code === 1 ? "Location permission was denied. Allow it in the browser, or tap the map." : "Couldn't get a location fix. Try again outside, or tap the map."),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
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

  function save() {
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
      accuracySource: preview.acc.source,
      nearestStation: preview.near?.station.code ?? null,
      baselineKm: preview.near ? Math.round(preview.near.km * 10) / 10 : null,
      mappedBy: who.trim() || "Anonymous",
      createdAt: new Date().toISOString(),
    };
    setFeatures((l) => [f, ...l]);
    setDraft(null);
    setForm(null);
    setSelectedId(f.id);
    flash(`Saved "${f.name}".`);
  }

  function cancel() { setDraft(null); setForm(null); }

  function remove(id: string) {
    const f = features.find((x) => x.id === id);
    if (!f || !confirm(`Delete "${f.name}"? This can't be undone.`)) return;
    setFeatures((l) => l.filter((x) => x.id !== id));
    setSelectedId(null);
  }

  function update(id: string, patch: Partial<MappedFeature>) {
    setFeatures((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  }

  async function onImport(file: File) {
    const text = await file.text();
    try {
      let added: MappedFeature[];
      if (/\.pos$/i.test(file.name)) {
        added = posToFeatures(parsePos(text), file.name, who || "Anonymous");
      } else {
        added = parseGeoJSON(text, file.name, who || "Anonymous");
      }
      added = added.map((f) => {
        if (f.nearestStation) return f;
        const [lon, lat] = featureCentroid(f.geometry);
        const near = nearestStation(lat, lon, stations);
        return { ...f, nearestStation: near?.station.code ?? null, baselineKm: near ? Math.round(near.km * 10) / 10 : null };
      });
      if (added.length === 0) return flash(`No usable features found in ${file.name}.`);
      setFeatures((l) => [...added, ...l]);
      const [lon, lat] = featureCentroid(added[0].geometry);
      setFlyTo({ lat, lon, zoom: 17, key: Date.now() });
      flash(`Imported ${added.length} feature${added.length === 1 ? "" : "s"} from ${file.name}.`);
    } catch {
      flash(`Couldn't read ${file.name}. Use an RTKLIB .pos file (lat/lon format) or GeoJSON.`);
    }
  }

  function addStation(code: string, lat: number, lon: number) {
    if (!code || !isFinite(lat) || !isFinite(lon)) return flash("Enter a station code, latitude and longitude.");
    setCustomStations((s) => [...s.filter((x) => x.code !== code), { code: code.toUpperCase(), name: code.toUpperCase(), lat, lon, custom: true }]);
    setFlyTo({ lat, lon, zoom: 11, key: Date.now() });
    flash(`Added CORS station ${code.toUpperCase()}.`);
  }

  const counts = (Object.keys(CATEGORIES) as Category[]).map((c) => [c, features.filter((f) => f.category === c).length] as const);
  const drawingNow = !!draft && !form;

  return (
    <div className="app">
      <aside className="panel" aria-label="Mapping panel">
        {message && <p className="flash" role="status">{message}</p>}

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
                <h2>Mapped so far</h2>
                <span className="muted">{features.length} total</span>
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
                <p className="empty">Nothing here yet. Pick a category above, then tap the map or use your location.</p>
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
                            <small>{f.kind}{f.condition !== "Good" && f.condition !== "Unknown" ? `, ${f.condition.toLowerCase()}` : ""}</small>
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
                ? "Tap the map where it is, or stand at it and use your location."
                : CATEGORIES[draft.category].geom === "LineString"
                  ? "Tap along the road, point by point. You can also walk it and add your location at each bend."
                  : "Tap each corner of the area. You can also walk the boundary and add your location at each corner."}
            </p>
            {CATEGORIES[draft.category].geom !== "Point" && <p className="muted">{draft.coords.length} point{draft.coords.length === 1 ? "" : "s"} added</p>}
            <div className="btn-row">
              <button className="btn" onClick={useMyLocation}>{CATEGORIES[draft.category].geom === "Point" ? "Use my location" : "Add my location"}</button>
              {CATEGORIES[draft.category].geom !== "Point" && (
                <>
                  <button className="btn" disabled={!draft.coords.length} onClick={() => setDraft({ ...draft, coords: draft.coords.slice(0, -1) })}>Undo point</button>
                  <button className="btn btn-primary" onClick={finishShape}>Finish shape</button>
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
            </label>
            <AccuracyCard metres={preview.acc.metres} source={preview.acc.source} near={preview.near} />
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
                <select value={selected.condition} onChange={(e) => update(selected.id, { condition: e.target.value as MappedFeature["condition"] })}>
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
          onSelect={(id) => { setDraft(null); setForm(null); setSelectedId(id); }}
          flyTo={flyTo}
        />
        <div className="legend" aria-hidden="true">
          <span><svg width="12" height="11" viewBox="0 0 18 16"><path d="M9 1 L17 15 H1 Z" fill="#fff" stroke="#1b2420" strokeWidth="2" /></svg> CORS station</span>
          <span><i className="ring" /> Position uncertainty, true to scale</span>
        </div>
      </main>
    </div>
  );
}

function AccuracyCard({ metres, source, near }: { metres: number; source: string; near: { station: Station; km: number } | null }) {
  const t = accuracyTier(metres);
  return (
    <div className={`acc-card acc-${t.id}`}>
      <div className="acc-figure">±{formatMetres(metres)}</div>
      <div>
        <strong>{t.label}</strong>
        <p>
          Estimated horizontal accuracy, from {source}.
          {near && isFinite(near.km) && <> Nearest CORS station: {near.station.code}, {near.km.toFixed(1)} km away.</>}
          {near && near.km > 250 && <> That is far for correction. Add a CORS station closer to you below the list.</>}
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
