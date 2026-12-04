import { dbConfigured, getSql } from "@/lib/db";
import { CONDITIONS } from "@/lib/features";

export async function PATCH(request: Request, ctx: RouteContext<"/api/features/[id]">) {
  if (!dbConfigured()) return Response.json({ error: "Shared database is not connected yet." }, { status: 503 });
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as { condition?: string };
  if (!CONDITIONS.includes(body.condition as (typeof CONDITIONS)[number])) {
    return Response.json({ error: "Only the condition can be changed." }, { status: 400 });
  }
  try {
    const sql = await getSql();
    const rows = await sql`UPDATE features SET data = jsonb_set(data, '{condition}', to_jsonb(${body.condition}::text)), updated_at = now()
                           WHERE id = ${id} RETURNING id`;
    if (rows.length === 0) return Response.json({ error: "That feature is not on the shared map." }, { status: 404 });
    return Response.json({ updated: id });
  } catch {
    return Response.json({ error: "Could not update the shared database." }, { status: 502 });
  }
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/features/[id]">) {
  if (!dbConfigured()) return Response.json({ error: "Shared database is not connected yet." }, { status: 503 });
  const { id } = await ctx.params;
  try {
    const sql = await getSql();
    await sql`DELETE FROM features WHERE id = ${id}`;
    return Response.json({ deleted: id });
  } catch {
    return Response.json({ error: "Could not delete from the shared database." }, { status: 502 });
  }
}
