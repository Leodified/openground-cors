import Link from "next/link";
import ShrinkDemo from "@/components/ShrinkDemo";
import AccuracyChart from "@/components/AccuracyChart";
import { STATIONS, STUDY } from "@/lib/corsData";

const near = STUDY.rows[0];

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="hero-text">
          <h1>Map what&apos;s broken on your street, and show exactly how precisely it&apos;s placed.</h1>
          <p className="hero-sub">
            Students mark the roads, parks and utilities around them. Survey of India&apos;s CORS network corrects each
            position, and every point on the map shows exactly how sure we are of it.
          </p>
          <div className="hero-actions">
            <Link href="/map" className="btn btn-primary btn-lg">Start mapping</Link>
            <Link href="/accuracy" className="btn btn-lg btn-ghost">See the accuracy study</Link>
          </div>
        </div>
        <ShrinkDemo />
      </section>

      <section className="band">
        <div className="band-inner">
          <h2>Three kinds of things to map</h2>
          <div className="kinds">
            <div className="kind" style={{ ["--cat" as string]: "var(--road)" }}>
              <svg viewBox="0 0 64 40" aria-hidden="true"><path d="M4 32 C 20 30, 30 10, 60 8" fill="none" stroke="var(--cat)" strokeWidth="5" strokeLinecap="round" /></svg>
              <h3>Roads</h3>
              <p>Traced as lines. Potholes, damaged stretches, footpaths, speed breakers, bus stops.</p>
            </div>
            <div className="kind" style={{ ["--cat" as string]: "var(--park)" }}>
              <svg viewBox="0 0 64 40" aria-hidden="true"><path d="M8 8 L52 4 L58 34 L12 36 Z" fill="color-mix(in srgb, var(--park) 22%, transparent)" stroke="var(--cat)" strokeWidth="2.5" strokeLinejoin="round" /></svg>
              <h3>Parks and open spaces</h3>
              <p>Outlined as areas. Parks, playgrounds, gardens, open grounds, trees.</p>
            </div>
            <div className="kind" style={{ ["--cat" as string]: "var(--util)" }}>
              <svg viewBox="0 0 64 40" aria-hidden="true"><circle cx="32" cy="20" r="14" fill="color-mix(in srgb, var(--util) 16%, transparent)" stroke="var(--cat)" strokeWidth="1.5" strokeDasharray="3 3" /><circle cx="32" cy="20" r="5" fill="var(--cat)" /></svg>
              <h3>Utilities</h3>
              <p>Dropped as points. Streetlights, water taps, manholes, electric poles, transformers, dustbins.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="band band-blue">
        <div className="band-inner split">
          <div>
            <h2>How a phone point becomes a survey point</h2>
            <p>A phone alone is off by a few metres. CORS stations sit on pillars at known positions and measure the same satellite errors your phone sees, so the errors can be removed.</p>
          </div>
          <ol className="flow">
            <li><strong>Log on site.</strong> Stand on the feature for a minute with Google&apos;s GnssLogger app recording raw satellite data.</li>
            <li><strong>Fetch CORS data.</strong> Download the nearest Survey of India station&apos;s recording for the same hours.</li>
            <li><strong>Correct with RTKLIB.</strong> The station is the base, your phone the rover. Out comes a corrected .pos file.</li>
            <li><strong>Import into OpenGround.</strong> Each stop becomes a point with its measured accuracy drawn to scale.</li>
          </ol>
        </div>
      </section>

      <section className="band">
        <div className="band-inner">
          <h2>From {(near.spp as number).toFixed(1)} m to {((near as { kinD?: number }).kinD! * 100).toFixed(1)} cm on real CORS data</h2>
          <p className="band-lede">
            We processed a full day from {STATIONS.length} Survey of India stations in Uttarakhand, with Dehradun as the base.
            Code correction cuts the error about ten times. Carrier phase processing brings it to a few centimetres, every 30 seconds, even 240 km from the station.
          </p>
          <AccuracyChart />
          <p><Link href="/accuracy" className="text-link">Full results, method and limits</Link></p>
        </div>
      </section>

      <footer className="footer">
        <div className="band-inner footer-inner">
          <p>OpenGround, built for the CORS Hackathon 2026 (Track 1, Problem Statement 3) by a student team from R M K Engineering College.</p>
          <p>CORS data: Survey of India. Processing: RTKLIB. Map data: OpenStreetMap contributors. Imagery: Esri.</p>
          <nav aria-label="Legal">
            <Link href="/privacy">Privacy policy</Link>
            <Link href="/terms">Terms of use</Link>
            <a href="https://github.com/Leodified/openground-cors">Source code</a>
          </nav>
        </div>
      </footer>
    </>
  );
}
