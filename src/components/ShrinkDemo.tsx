"use client";

import { useEffect, useRef, useState } from "react";
import { STUDY } from "@/lib/corsData";

// Real numbers from our study: the nearest rover (NTHR, 37 km from the DEHD base).
const near = STUDY.rows[0];
const LEVELS = [
  { id: "phone", label: "Phone GPS", metres: near.spp as number, note: "No correction" },
  { id: "dgnss", label: "CORS code", metres: near.dgnss as number, note: "Corrected with a CORS station" },
  { id: "carrier", label: "CORS carrier phase", metres: (near as { kinD?: number }).kinD as number, note: "Carrier phase corrected with CORS" },
] as const;

const PX_PER_M = 22; // drawing scale: 1 metre = 22 px
const fmt = (m: number) => (m < 1 ? `${(m * 100).toFixed(m < 0.1 ? 1 : 0)} cm` : `${m.toFixed(1)} m`);

// Deterministic wobbly rings, like contour lines on a survey sheet.
function contour(cx: number, cy: number, r: number, seed: number) {
  const pts: string[] = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const k = r * (1 + 0.08 * Math.sin(3 * a + seed) + 0.05 * Math.sin(5 * a + seed * 2.3));
    pts.push(`${(cx + k * Math.cos(a)).toFixed(1)},${(cy + k * 0.72 * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
}

export default function ShrinkDemo() {
  const [level, setLevel] = useState<(typeof LEVELS)[number]["id"]>("phone");
  const touched = useRef(false);
  useEffect(() => {
    const t = setTimeout(() => { if (!touched.current) setLevel("dgnss"); }, 1400);
    return () => clearTimeout(t);
  }, []);
  const cur = LEVELS.find((l) => l.id === level)!;
  const r = Math.max(cur.metres * PX_PER_M, 2.5);
  const cx = 360, cy = 173;

  return (
    <figure className="demo">
      <svg viewBox="0 0 560 420" role="img" aria-label={`A streetlight with a position uncertainty of ${fmt(cur.metres)}`}>
        <defs>
          <clipPath id="demo-clip"><rect width="560" height="420" rx="14" /></clipPath>
        </defs>
        <g clipPath="url(#demo-clip)">
          <rect width="560" height="420" className="demo-ground" />
          {[60, 120, 180, 240, 300, 360].map((rr, i) => (
            <path key={rr} d={contour(120, 360, rr, i * 0.9)} className="demo-contour" />
          ))}
          {/* blocks */}
          <rect x="20" y="20" width="210" height="140" rx="6" className="demo-block" />
          <rect x="370" y="20" width="170" height="140" rx="6" className="demo-block" />
          <rect x="20" y="270" width="210" height="130" rx="6" className="demo-park" />
          <rect x="370" y="270" width="170" height="130" rx="6" className="demo-block" />
          {/* roads */}
          <rect x="0" y="180" width="560" height="70" className="demo-road" />
          <rect x="250" y="0" width="100" height="420" className="demo-road" />
          <line x1="0" y1="215" x2="250" y2="215" className="demo-lane" />
          <line x1="350" y1="215" x2="560" y2="215" className="demo-lane" />
          <line x1="300" y1="0" x2="300" y2="180" className="demo-lane" />
          <line x1="300" y1="250" x2="300" y2="420" className="demo-lane" />
          {/* uncertainty */}
          <circle cx={cx} cy={cy} r={r} className="demo-ring" />
          <circle cx={cx} cy={cy} r={5} className="demo-dot" />
        </g>
        <g className="demo-scale" transform="translate(28 392)">
          <line x1="0" y1="0" x2={PX_PER_M} y2="0" />
          <line x1="0" y1="-4" x2="0" y2="4" />
          <line x1={PX_PER_M} y1="-4" x2={PX_PER_M} y2="4" />
          <text x={PX_PER_M + 8} y="4">1 m</text>
        </g>
      </svg>
      <figcaption>
        <div className="demo-readout">
          <span className="demo-value" aria-live="polite">±{fmt(cur.metres)}</span>
          <span className="demo-note">{cur.note}. Measured on Survey of India CORS data, {near.km} km from the base station.</span>
        </div>
        <div className="seg" role="group" aria-label="Positioning method">
          {LEVELS.map((l) => (
            <button key={l.id} aria-pressed={level === l.id} onClick={() => { touched.current = true; setLevel(l.id); }}>{l.label}</button>
          ))}
        </div>
      </figcaption>
    </figure>
  );
}
