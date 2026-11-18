import { getDb } from "@/db";
import { journalAudit } from "@/db/schema";
import { getSession } from "@/lib/session";
import { listerAnomalies, STATUTS_ANOMALIE, type StatutAnomalie } from "@/lib/anomalies-paie-db";

export const dynamic = "force-dynamic";
const cel = (v: unknown) => { const s = String(v ?? "").replace(/[\r\n]+/g, " "); return /[;"]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s; };

/** Export CSV des anomalies d'une période (RH uniquement, journalisé). Les cellules commençant par =, +, - ou @ sont neutralisées (injection de formule). */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  if (s.role !== "RH_ADMIN") return new Response("Accès refusé", { status: 403 });
  const id = Number(new URL(req.url).searchParams.get("periode"));
  if (!Number.isInteger(id)) return new Response("Paramètre periode attendu", { status: 400 });
  const db = await getDb(), a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const l = await listerAnomalies(db, a, { idPeriode: id });
  const t = ["matricule;nom;prenom;service;controle;priorite;statut;valeur_detectee;valeur_attendue;libelle;proprietaire;decision;commentaire;justificatif;resolu_le;resolu_par",
    ...l.map((x) => [x.idCollaborateur, x.nom, x.prenom, x.service, x.controle, x.priorite, STATUTS_ANOMALIE[x.statut as StatutAnomalie] ?? x.statut, x.valeurDetectee, x.valeurAttendue, x.libelle, x.proprietaire, x.decision, x.commentaire, x.justificatif, x.resoluLe?.toISOString() ?? "", x.resolveur].map(cel).join(";"))].join("\r\n");
  await db.insert(journalAudit).values({ idUtilisateur: s.idUtilisateur, action: "paie_anomalies_export", objet: String(id), detail: { lignes: l.length } });
  return new Response("﻿" + t, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="anomalies-paie-${id}.csv"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
