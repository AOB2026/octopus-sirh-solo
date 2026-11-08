import { sql } from "drizzle-orm";
import { getDb } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    return Response.json({ application: "Octopus", etat: "ok", base: "ok" });
  } catch (e) {
    return Response.json(
      { application: "Octopus", etat: "erreur", base: "injoignable", detail: String(e) },
      { status: 503 },
    );
  }
}
