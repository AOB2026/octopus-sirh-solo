import { getDb } from "@/db";
import { journalAudit } from "@/db/schema";
import { getSession } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { matrice, MODES, type ModeAffichage } from "@/lib/gta-masse-db";
import { genererXlsx, neutreTexte } from "@/lib/xlsx";

export const dynamic = "force-dynamic";
/** Export XLSX de la matrice de saisie en masse (même périmètre que l'écran) ; sert aussi de modèle d'import. Journalisé. */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  if (s.role === "COLLABORATEUR") return new Response("Accès refusé", { status: 403 });
  const u = new URL(req.url), mode = (u.searchParams.get("mode") ?? "horaires") as ModeAffichage;
  const debut = u.searchParams.get("debut") ?? "", fin = u.searchParams.get("fin") ?? "";
  if (!(mode in MODES) || !/^\d{4}-\d{2}-\d{2}$/.test(debut) || !/^\d{4}-\d{2}-\d{2}$/.test(fin) || fin < debut) return new Response("Paramètres invalides", { status: 400 });
  const db = await getDb(), a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const m = await matrice(db, a, { mode, code: u.searchParams.get("code") ?? "", debut, fin, service: u.searchParams.get("service") || undefined, manager: Number(u.searchParams.get("manager")) || undefined }, (await getDateReference(db)).date);
  const fr = (d: string) => d.split("-").reverse().join("/");
  const xlsx = await genererXlsx(`GTA - ${MODES[mode]}`, [{ nom: "Saisie", colonnes: [{ titre: "Matricule", cle: "id", format: "entier" as const }, { titre: "Nom", cle: "nom", format: "texte" as const }, ...m.dates.map((d) => ({ titre: fr(d), cle: d, format: "texte" as const }))],
    lignes: m.lignes.map((l) => ({ id: l.id, nom: neutreTexte(l.nom), ...Object.fromEntries(m.dates.map((d) => [d, neutreTexte(l.cellules[d]?.valeur ?? "")])) })) }]);
  await db.insert(journalAudit).values({ idUtilisateur: s.idUtilisateur, action: "gta_export_matrice", objet: mode, detail: { debut, fin, lignes: m.lignes.length } });
  return new Response(Buffer.from(xlsx), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="gta-${mode}-${debut}.xlsx"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
