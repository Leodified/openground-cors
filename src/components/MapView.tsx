"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CATEGORIES, featureCentroid, type MappedFeature } from "@/lib/features";
import { formatMetres, type Station } from "@/lib/cors";

type Props = {
  features: MappedFeature[];
  stations: Station[];
  selectedId: string | null;
  draft: [number, number][]; // [lon, lat]
  draftColor: string;
  drawing: boolean;
  onMapClick: (lon: number, lat: number) => void;
  onSelect: (id: string) => void;
  flyTo: { lat: number; lon: number; zoom: number; key: number } | null;
};

const stationIcon = (code: string) =>
  L.divIcon({
    className: "station-icon",
    html: `<svg width="18" height="16" viewBox="0 0 18 16" aria-hidden="true"><path d="M9 1 L17 15 H1 Z" fill="#fff" stroke="#1b2420" stroke-width="1.6"/><circle cx="9" cy="10" r="1.8" fill="#1b2420"/></svg><span>${code}</span>`,
    iconSize: [18, 16],
    iconAnchor: [9, 12],
  });

export default function MapView(p: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const featureLayer = useRef<L.LayerGroup | null>(null);
  const stationLayer = useRef<L.LayerGroup | null>(null);
  const draftLayer = useRef<L.LayerGroup | null>(null);
  const clickRef = useRef(p.onMapClick);
  const selectRef = useRef(p.onSelect);
  clickRef.current = p.onMapClick;
  selectRef.current = p.onSelect;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: false, attributionControl: true }).setView([30.32, 78.6], 8);
    L.control.zoom({ position: "bottomright" }).addTo(m);
    L.control.scale({ position: "bottomleft", imperial: false }).addTo(m);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 20,
      maxNativeZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    stationLayer.current = L.layerGroup().addTo(m);
    featureLayer.current = L.layerGroup().addTo(m);
    draftLayer.current = L.layerGroup().addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => clickRef.current(e.latlng.lng, e.latlng.lat));
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const g = stationLayer.current;
    if (!g) return;
    g.clearLayers();
    p.stations.forEach((s) =>
      L.marker([s.lat, s.lon], { icon: stationIcon(s.code), keyboard: false })
        .bindTooltip(`CORS ${s.code}${s.name !== s.code ? `, ${s.name}` : ""}`, { direction: "top", offset: [0, -10] })
        .addTo(g),
    );
  }, [p.stations]);

  useEffect(() => {
    const g = featureLayer.current;
    if (!g) return;
    g.clearLayers();
    for (const f of p.features) {
      const color = CATEGORIES[f.category].color;
      const sel = f.id === p.selectedId;
      const pick = (layer: L.Layer) => layer.on("click", (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        selectRef.current(f.id);
      });
      const tip = `${f.name}, ±${formatMetres(f.accuracyM)}`;
      if (f.geometry.type === "Point") {
        const [lon, lat] = f.geometry.coordinates;
        // The uncertainty circle is drawn to true ground scale.
        L.circle([lat, lon], { radius: Math.max(f.accuracyM, 0.01), color, weight: 1, opacity: 0.7, fillOpacity: sel ? 0.22 : 0.1, dashArray: "3 3", interactive: false }).addTo(g);
        pick(L.circleMarker([lat, lon], { radius: sel ? 7 : 5, color: "#fff", weight: 2, fillColor: color, fillOpacity: 1 }).bindTooltip(tip).addTo(g));
      } else if (f.geometry.type === "LineString") {
        const ll = f.geometry.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]);
        L.polyline(ll, { color, weight: sel ? 9 : 7, opacity: 0.18, interactive: false }).addTo(g);
        pick(L.polyline(ll, { color, weight: sel ? 4 : 3 }).bindTooltip(tip).addTo(g));
      } else {
        const ll = f.geometry.coordinates[0].map(([lon, lat]) => [lat, lon] as [number, number]);
        pick(L.polygon(ll, { color, weight: sel ? 3 : 2, fillOpacity: sel ? 0.3 : 0.18 }).bindTooltip(tip).addTo(g));
      }
      if (sel && f.nearestStation) {
        const s = p.stations.find((x) => x.code === f.nearestStation);
        if (s) {
          const [lon, lat] = featureCentroid(f.geometry);
          L.polyline([[lat, lon], [s.lat, s.lon]], { color: "#1b2420", weight: 1.2, dashArray: "6 5", interactive: false }).addTo(g);
        }
      }
    }
  }, [p.features, p.selectedId, p.stations]);

  useEffect(() => {
    const g = draftLayer.current;
    if (!g) return;
    g.clearLayers();
    const ll = p.draft.map(([lon, lat]) => [lat, lon] as [number, number]);
    if (ll.length > 1) L.polyline(ll, { color: p.draftColor, weight: 3, dashArray: "6 4" }).addTo(g);
    ll.forEach((x) => L.circleMarker(x, { radius: 4, color: p.draftColor, weight: 2, fillColor: "#fff", fillOpacity: 1 }).addTo(g));
  }, [p.draft, p.draftColor]);

  useEffect(() => {
    if (map.current) map.current.getContainer().style.cursor = p.drawing ? "crosshair" : "";
  }, [p.drawing]);

  useEffect(() => {
    if (p.flyTo && map.current) map.current.flyTo([p.flyTo.lat, p.flyTo.lon], p.flyTo.zoom, { duration: 0.8 });
  }, [p.flyTo]);

  return <div ref={el} className="map" role="application" aria-label="Map of mapped features and CORS stations" />;
}
