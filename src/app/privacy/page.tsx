export const metadata = { title: "Privacy policy: OpenGround" };

export default function Privacy() {
  return (
    <article className="page">
      <h1>Privacy policy</h1>
      <p className="lede">OpenGround collects only what you choose to put on the map. Last updated 4 December 2026.</p>
      <h2>What we store</h2>
      <ul>
        <li>The features you map: their type, name, condition, notes, position and accuracy.</li>
        <li>The name you type in the &quot;Your name&quot; box, shown on the features you map. Use a nickname if you prefer.</li>
        <li>The date and time each feature was mapped.</li>
      </ul>
      <h2>What we do not store</h2>
      <ul>
        <li>Your location history. The app reads your location only when you press &quot;Use my location&quot;, and saves only the point you map.</li>
        <li>Accounts, passwords, email addresses or phone numbers.</li>
        <li>Advertising or tracking cookies.</li>
      </ul>
      <h2>Who can see it</h2>
      <p>Mapped features are shared with everyone who uses this OpenGround map, because the purpose is a shared community map. Do not put personal information about yourself or others in names or notes.</p>
      <h2>Services we use</h2>
      <p>The site is hosted on Vercel. Map tiles come from OpenStreetMap and Esri, which receive your browser&apos;s requests for map images. Feature data is stored in a Neon Postgres database.</p>
      <h2>Removing data</h2>
      <p>You can delete any feature from the map. To ask for anything else to be removed, contact the team through the project&apos;s GitHub page.</p>
    </article>
  );
}
