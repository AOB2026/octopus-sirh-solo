import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { filtrerTableur, journaliserExportTableur, tableurPaie } from "@/lib/tableur-paie-db";
import { filtreDepuisParams } from "@/lib/tableur-params";
import { genererXlsx, neutreTexte } from "@/lib/xlsx";

export const dynamic = "force-dynamic";
/** Export Excel du tableur de paie, avec les mêmes filtres que l'écran. RH uniquement, export journalisé. */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  if (s.role !== "RH_ADMIN") return new Response("Accès refusé", { status: 403 });
  const u = new URL(req.url).searchParams, id = Number(u.get("periode")), db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const t = Number.isInteger(id) ? await tableurPaie(db, a, id) : null;
  if (!t) return new Response("Période introuvable", { status: 404 });
  const f = filtrerTableur(t, filtreDepuisParams(u));
  const lignes = f.lignes.map((l) => ({ matricule: l.id, nom: neutreTexte(l.nom), service: neutreTexte(l.service), ...Object.fromEntries(f.colonnes.map((c) => [c.cle, l.v[c.cle] ?? null])) }));
  lignes.push({ matricule: null as never, nom: "TOTAL", service: "", ...f.totaux });
  const xlsx = await genererXlsx("Tableur de paie", [{
    nom: "Paie", colonnes: [{ titre: "Matricule", cle: "matricule", format: "entier" }, { titre: "Salarié", cle: "nom", largeur: 26 }, { titre: "Service", cle: "service" },
      ...f.colonnes.map((c) => ({ titre: c.famille === "Totaux" ? c.libelle : `${c.libelle} (${c.famille.toLowerCase()})`, cle: c.cle, format: c.cle === "T:heures" ? "decimal" as const : "euro2" as const, largeur: Math.min(40, Math.max(14, c.libelle.length + 4)) }))],
    lignes,
  }]);
  await journaliserExportTableur(db, a, id, f.lignes.length);
  return new Response(Buffer.from(xlsx), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="tableur-paie-${id}.xlsx"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
