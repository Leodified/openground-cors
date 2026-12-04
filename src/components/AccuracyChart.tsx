import { STUDY } from "@/lib/corsData";

const SERIES = [
  { key: "spp", label: "Phone-style, no CORS", color: "var(--m)" },
  { key: "dgnss", label: "CORS code correction", color: "var(--dm)" },
  { key: "kinD", label: "CORS carrier phase, every 30 s", color: "var(--blue-2)" },
  { key: "staticD", label: "CORS static, 24 hours", color: "var(--cm)" },
] as const;

export default function AccuracyChart() {
  const rows = STUDY.rows.filter((r) => r.code !== "JOSH");
  const W = 720, H = 360, L = 64, R = 16, T = 16, B = 48;
  const xMax = 260;
  const yMin = 0.005, yMax = 10;
  const x = (km: number) => L + (km / xMax) * (W - L - R);
  const y = (m: number) => T + (1 - (Math.log10(m) - Math.log10(yMin)) / (Math.log10(yMax) - Math.log10(yMin))) * (H - T - B);
  const ticks = [0.01, 0.1, 1, 10];
  const tickLabel = (m: number) => (m < 1 ? `${m * 100} cm` : `${m} m`);
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Horizontal error against distance to the CORS base station, log scale">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" className="tick">{tickLabel(t)}</text>
          </g>
        ))}
        {[0, 50, 100, 150, 200, 250].map((k) => (
          <g key={k}>
            <line x1={x(k)} x2={x(k)} y1={H - B} y2={H - B + 5} className="axis" />
            <text x={x(k)} y={H - B + 20} textAnchor="middle" className="tick">{k} km</text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="axis" />
        <text x={(W + L) / 2} y={H - 6} textAnchor="middle" className="axis-label">Distance from the Dehradun (DEHD) base station</text>
        {SERIES.map((s) => {
          const pts = rows.filter((r) => r[s.key] != null).sort((a, b) => a.km - b.km);
          return (
            <g key={s.key}>
              <polyline fill="none" stroke={s.color} strokeWidth={1.5} strokeOpacity={0.55} points={pts.map((r) => `${x(r.km)},${y(r[s.key] as number)}`).join(" ")} />
              {pts.map((r) => (
                <circle key={r.code} cx={x(r.km)} cy={y(r[s.key] as number)} r={4.5} fill={s.color}>
                  <title>{`${r.code}, ${r.km} km: ${r[s.key]} m`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
      <figcaption className="key">
        {SERIES.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}
      </figcaption>
    </figure>
  );
}
