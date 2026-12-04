export const metadata = { title: "Terms of use: OpenGround" };

export default function Terms() {
  return (
    <article className="page">
      <h1>Terms of use</h1>
      <p className="lede">OpenGround is a student project built for the CORS Hackathon 2026. Last updated 4 December 2026.</p>
      <h2>Use it fairly</h2>
      <ul>
        <li>Map real things you have seen. Do not add false or misleading features.</li>
        <li>Do not add personal information, offensive content or anything that identifies private individuals.</li>
        <li>Do not trespass or put yourself at risk to map something. Stay off the road while logging positions.</li>
      </ul>
      <h2>Accuracy</h2>
      <p>Accuracy figures are estimates from our CORS study and the method you select. They are not a certified survey. Do not use OpenGround for legal boundaries, excavation or safety decisions.</p>
      <h2>Data and credits</h2>
      <p>CORS data is provided by Survey of India for the hackathon. Base maps are from OpenStreetMap contributors and Esri. The source code is on GitHub.</p>
      <h2>Changes</h2>
      <p>We may remove features that break these terms, and may change or stop the service at any time.</p>
    </article>
  );
}
