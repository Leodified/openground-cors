export const metadata = { title: "How it works: OpenGround" };

export default function About() {
  return (
    <article className="page">
      <h1>How OpenGround works</h1>
      <p className="lede">
        OpenGround lets students map the roads, parks and utilities around them, and records how accurately each one was
        positioned. A streetlight logged with a phone and one logged with CORS correction look the same on most maps.
        Here the difference is visible: every point carries a circle drawn to its true uncertainty.
      </p>

      <h2>Mapping in the field</h2>
      <ol className="steps">
        <li><strong>Pick what you are mapping.</strong> Utilities are points, roads are lines, parks are areas.</li>
        <li><strong>Mark its position.</strong> Tap the map, or stand at the spot and use your location. For roads and parks, add a point at each bend or corner.</li>
        <li><strong>Describe it.</strong> Type, name, condition and notes, so the map is useful to whoever fixes it.</li>
        <li><strong>Say how it was measured.</strong> OpenGround estimates the accuracy from the method and the distance to the nearest CORS station.</li>
      </ol>

      <h2>Getting CORS accuracy from a phone</h2>
      <ol className="steps">
        <li><strong>Log raw satellite data.</strong> Run Google&apos;s GnssLogger app on an Android phone while you stand on each feature for a minute.</li>
        <li><strong>Get CORS data for the same time.</strong> Download the nearest Survey of India CORS station&apos;s RINEX files for that day.</li>
        <li><strong>Process with RTKLIB.</strong> Use the CORS station as the base and your phone log as the rover. Save the output as a .pos file with latitude and longitude.</li>
        <li><strong>Import the .pos file.</strong> OpenGround turns each stop into a point and keeps the solution quality and accuracy from RTKLIB.</li>
      </ol>

      <h2>Accuracy grades</h2>
      <dl className="grades">
        <dt className="acc-cm">Survey grade, under 10 cm</dt>
        <dd>Good enough for property lines and engineering drawings.</dd>
        <dt className="acc-dm">Mapping grade, 10 cm to 1 m</dt>
        <dd>Good enough to tell which side of the road a pole is on, or which manhole is blocked.</dd>
        <dt className="acc-m">Navigation grade, over 1 m</dt>
        <dd>Good enough to find the feature again, not to measure it.</dd>
      </dl>

      <h2>Your data</h2>
      <p>
        Features are saved in this browser. Export them as GeoJSON or CSV to share with your team or open in QGIS.
      </p>
    </article>
  );
}
