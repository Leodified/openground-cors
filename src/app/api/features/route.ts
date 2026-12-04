import { connection } from "next/server";
import { dbConfigured, getSql } from "@/lib/db";
import { cleanFeature } from "@/lib/validate";

export async function GET() {
  await connection();
  if (!dbConfigured()) return Response.json({ error: "Shared database is not connected yet." }, { status: 503 });
  try {
    const sql = await getSql();
    const rows = (await sql`SELECT data FROM features ORDER BY created_at DESC LIMIT 5000`) as { data: unknown }[];
    return Response.json({ features: rows.map((r) => r.data) });
  } catch {
    return Response.json({ error: "Could not reach the shared database." }, { status: 502 });
  }
}

export async function POST(request: Request) {
  if (!dbConfigured()) return Response.json({ error: "Shared database is not connected yet." }, { status: 503 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Send the feature as JSON." }, { status: 400 });
  }
  const list = Array.isArray(body) ? body.slice(0, 500) : [body];
  const clean = list.map(cleanFeature).filter((f) => f !== null);
  if (clean.length === 0) return Response.json({ error: "No valid features in the request." }, { status: 400 });
  try {
    const sql = await getSql();
    for (const f of clean) {
      await sql`INSERT INTO features (id, data) VALUES (${f.id}, ${JSON.stringify(f)}::jsonb)
                ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
    }
    return Response.json({ saved: clean.map((f) => f.id) });
  } catch {
    return Response.json({ error: "Could not save to the shared database." }, { status: 502 });
  }
}
