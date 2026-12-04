import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let sqlClient: NeonQueryFunction<false, false> | null = null;
let ready: Promise<void> | null = null;

// Neon on Vercel sets DATABASE_URL by default; a custom prefix gives <PREFIX>_URL instead.
function dbUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.STORAGE_URL || process.env.NEON_DATABASE_URL || "";
}

export function dbConfigured() {
  return Boolean(dbUrl());
}

/** Lazy client: never touches the database at build time. Creates the table on first use. */
export async function getSql() {
  const url = dbUrl();
  if (!url) throw new Error("DATABASE_URL is not set");
  if (!sqlClient) sqlClient = neon(url);
  const sql = sqlClient;
  if (!ready) {
    ready = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS features (
        id text PRIMARY KEY,
        data jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`;
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  await ready;
  return sql;
}
