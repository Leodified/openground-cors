import { STUDY, STATIONS } from "@/lib/corsData";

export const metadata = { title: "Accuracy study: OpenGround" };

const SERIES = [
  { key: "spp", label: "Standalone, no CORS", color: "#c2362b" },
  { key: "dgnss", label: "CORS code correction (DGNSS)", color: "#c98a16" },
  { key: "kin", label: "CORS carrier phase, float", color: "#1f63a8" },
  { key: "static", label: "CORS static, 24 hours", color: "#2d7a4b" },
] as const;

function Chart() {
  const rows = STUDY.rows.filter((r) => r.code !== "JOSH");
  const W = 720, H = 360, L = 64, R = 16, T = 16, B = 48;
  const xMax = 260;
  const yMin = 0.01, yMax = 10;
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
              <polyline fill="none" stroke={s.color} strokeWidth={1.5} strokeOpacity={0.5} points={pts.map((r) => `${x(r.km)},${y(r[s.key] as number)}`).join(" ")} />
              {pts.map((r) => <circle key={r.code} cx={x(r.km)} cy={y(r[s.key] as number)} r={4} fill={s.color}><title>{`${r.code}, ${r.km} km: ${r[s.key]} m`}</title></circle>)}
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

const fmt = (m: number | null) => (m == null ? "n/a" : m < 1 ? `${(m * 100).toFixed(1)} cm` : `${m.toFixed(2)} m`);

export default function Accuracy() {
  const near = STUDY.rows[0];
  return (
    <article className="page">
      <h1>How much does CORS improve a position?</h1>
      <p className="lede">
        We processed one full day of Survey of India CORS data ({STUDY.date}) from {STATIONS.length} stations in
        Uttarakhand. Dehradun (DEHD) acted as the base. Every other station was treated as a point to be measured,
        and we compared each computed position with the station&apos;s known coordinates.
      </p>

      <Chart />

      <h2>What the numbers say</h2>
      <p>
        Without correction, positions were off by about 3.1 to 3.7 m. Correcting with the CORS base cut that to
        {" "}{fmt(near.dgnss)} at {near.km} km using code measurements alone, and to {fmt(near.static)} with a 24 hour
        static solution. Accuracy falls off with distance from the base, roughly 2.3 mm per kilometre for code
        correction and 1 mm per kilometre for static. That is why a dense CORS network matters, and it is the model
        OpenGround uses to put an accuracy figure on every mapped feature.
      </p>

      <h2>Results by station</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Station</th><th className="num">Distance</th><th className="num">Standalone</th><th className="num">DGNSS</th><th className="num">Carrier float</th><th className="num">Static 24 h</th></tr>
          </thead>
          <tbody>
            {STUDY.rows.map((r) => (
              <tr key={r.code} className={r.code === "JOSH" ? "flagged" : undefined}>
                <td>{r.code}{r.code === "JOSH" ? " *" : ""}</td>
                <td className="num">{r.km} km</td>
                <td className="num">{fmt(r.spp)}</td>
                <td className="num">{fmt(r.dgnss)}</td>
                <td className="num">{fmt(r.kin)}</td>
                <td className="num">{fmt(r.static)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        Horizontal RMS error over all epochs (static: final solution). * Joshimath shows a constant 1.29 m offset to the
        north from two different base stations (DEHD and RUDR), so the coordinates in its data file are likely off,
        not the observations. It is left out of the accuracy model. Munsiyari (MUNS) recorded only part of the day and
        was not used.
      </p>

      <h2>Method</h2>
      <ul>
        <li>Data: RINEX 3.04 observation and navigation files, 30 second interval, GPS, GLONASS, Galileo, BeiDou, QZSS and NavIC, from Trimble Alloy receivers.</li>
        <li>Software: RTKLIB (rnx2rtkp), dual frequency, broadcast ephemerides.</li>
        <li>Modes: single point (no correction), DGNSS, kinematic carrier phase and static, each against DEHD.</li>
        <li>Reference: station coordinates from the RINEX headers, checked against the 24 hour static solutions.</li>
      </ul>

      <h2>Limits</h2>
      <ul>
        <li>Carrier phase ambiguities did not fix with broadcast orbits over these 37 to 241 km baselines, so the kinematic results are float solutions. Precise orbits and antenna calibration should improve this.</li>
        <li>These are geodetic receivers on fixed pillars. A phone in a student&apos;s hand will be noisier, so field tests with phone data are the next step.</li>
        <li>Results are for one day. Repeating across all 31 days in the dataset will show how stable they are.</li>
      </ul>
    </article>
  );
}
