import { STUDY, STATIONS } from "@/lib/corsData";
import AccuracyChart from "@/components/AccuracyChart";

export const metadata = { title: "Accuracy study: OpenGround" };

const fmt = (m: number | null) => (m == null ? "n/a" : m < 1 ? `${(m * 100).toFixed(1)} cm` : `${m.toFixed(2)} m`);

export default function Accuracy() {
  const near = STUDY.rows[0];
  return (
    <article className="page">
      <h1>How much does CORS improve a position?</h1>
      <p className="lede">
        From about 3.3 m to a few centimetres. We processed one full day of Survey of India CORS data ({STUDY.date})
        from {STATIONS.length} stations in Uttarakhand. Dehradun (DEHD) acted as the base. Every other station was
        treated as a point to be measured, and we compared each computed position with its known coordinates.
      </p>

      <AccuracyChart />

      <h2>What the numbers say</h2>
      <p>
        Without correction, positions were off by 3.1 to 3.7 m. Code correction from the CORS base cut that to
        {" "}{fmt(near.dgnss)} at {near.km} km, getting worse with distance. Carrier phase processing with all
        satellite systems and the atmosphere estimated per satellite reached {fmt(near.kinD as number)} at {near.km} km,
        epoch by epoch every 30 seconds, and stayed between 2 and 6 cm all the way to 241 km. A 24 hour static
        solution reached under 1 cm at the best station.
      </p>
      <p>
        OpenGround uses these results as its accuracy model: code correction grows about 2.3 mm per kilometre from the
        station, carrier phase about 0.04 mm per kilometre on top of 3 cm.
      </p>

      <h2>Results by station</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Station</th><th className="num">Distance</th><th className="num">No CORS</th><th className="num">CORS code</th><th className="num">Carrier, first pass</th><th className="num">Carrier, improved</th><th className="num">Static 24 h</th></tr>
          </thead>
          <tbody>
            {STUDY.rows.map((r) => (
              <tr key={r.code} className={r.code === "JOSH" ? "flagged" : undefined}>
                <td>{r.code}{r.code === "JOSH" ? " *" : ""}</td>
                <td className="num">{r.km} km</td>
                <td className="num">{fmt(r.spp)}</td>
                <td className="num">{fmt(r.dgnss)}</td>
                <td className="num">{fmt(r.kin)}</td>
                <td className="num"><strong>{fmt((r as { kinD?: number }).kinD ?? null)}</strong></td>
                <td className="num">{fmt((r as { staticD?: number }).staticD ?? null)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        Horizontal RMS error. Carrier columns: every 30 second epoch after the first hour of convergence. Static: the
        final 24 hour solution. * Joshimath shows the same offset of about 1.3 m from two different base stations
        (DEHD and RUDR), so the coordinates recorded for it are likely off, not its observations. It is left out of
        the accuracy model. Munsiyari (MUNS) recorded only part of the day and was not used.
      </p>

      <h2>Method</h2>
      <ul>
        <li>Data: RINEX 3.04 observation and navigation files, 30 second interval, from Trimble Alloy receivers tracking GPS, GLONASS, Galileo, BeiDou, QZSS and NavIC.</li>
        <li>Software: RTKLIB (rnx2rtkp), dual frequency, broadcast ephemerides.</li>
        <li>First pass: GPS only, broadcast ionosphere model, Saastamoinen troposphere.</li>
        <li>Improved: GPS, Galileo, BeiDou and QZSS; slant ionospheric delay and zenith tropospheric delay estimated in the filter; 15 degree elevation mask. This one change took carrier phase errors from 18 to 87 cm down to 2 to 6 cm.</li>
        <li>Reference: station coordinates from the RINEX headers, checked against the 24 hour static solutions.</li>
      </ul>

      <h2>Limits</h2>
      <ul>
        <li>Integer ambiguities did not fix with broadcast orbits on these 37 to 241 km baselines; the centimetre results are float solutions after about an hour of convergence. A nearer base, or precise orbits, would shorten that.</li>
        <li>Heights show a steady 19 to 27 cm offset at every station, which points to antenna height and antenna model differences rather than random error. We report horizontal accuracy only.</li>
        <li>These are survey receivers on fixed pillars. A phone in a student&apos;s hand is noisier, so field tests with phone data are the next step.</li>
        <li>Results are for one day. Repeating across all 31 days in the dataset will show how stable they are.</li>
      </ul>
    </article>
  );
}
