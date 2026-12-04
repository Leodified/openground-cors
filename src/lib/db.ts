import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let sqlClient: NeonQueryFunction<false, false> | null = null;
let ready: Promise<void> | null = null;

export function dbConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

/** Lazy client: never touches the database at build time. Creates the table on first use. */
export async function getSql() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  if (!sqlClient) sqlClient = neon(process.env.DATABASE_URL);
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
