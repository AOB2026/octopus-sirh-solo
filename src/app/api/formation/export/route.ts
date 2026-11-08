import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { listerCatalogue } from "@/lib/formation-db";

export const dynamic = "force-dynamic";
const cellule = (v: unknown) => { let t = String(v ?? ""); if (/^[=+\-@]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; }; // neutralise les formules de tableur

/** Catalogue au format CSV (séparateur « ; », virgule décimale, BOM pour Excel). Le coût n'est fourni qu'aux RH. */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  const p = new URL(req.url).searchParams;
  const liste = await listerCatalogue(await getDb(), { q: p.get("q") ?? undefined, domaine: p.get("domaine") ?? undefined, type: p.get("type") ?? undefined, organisme: p.get("organisme") ?? undefined, statut: p.get("statut") ?? undefined, dureeMax: Number(p.get("duree")) || undefined });
  const rh = s.role === "RH_ADMIN";
  const virgule = (x: string) => x.replace(".", ",");
  const lignes = [["intitule", "domaine", "type", "duree_heures", ...(rh ? ["cout_unitaire"] : []), "organisme", "statut", "sessions", "prochaine_session"].join(";")];
  for (const f of liste) lignes.push([cellule(f.intitule), cellule(f.domaine), cellule(f.typeFormation), virgule(String(Number(f.dureeHeures))), ...(rh ? [virgule(Number(f.coutUnitaire).toFixed(2))] : []), cellule(f.organisme), cellule(f.statut), String(f.sessions.length), f.sessions[0]?.dateDebut ?? ""].join(";"));
  return new Response("﻿" + lignes.join("\r\n") + "\r\n", { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="catalogue-formations.csv"', "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
