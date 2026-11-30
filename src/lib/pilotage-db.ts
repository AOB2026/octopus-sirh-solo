import { correspond, type FiltreOrga } from "./organisation";
import { and, eq, gte, lte, ne } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, demandesAbsence, journalAudit } from "@/db/schema";
import { ajouterJours } from "./gta";
import type { Acteur } from "./gta-db";
import { getParamPaie } from "./paie-db";
import { creerChecklistDepart, supprimerChecklistDepart } from "./offboarding-db";
import { calculerPilotage, MOTIFS_SORTIE, motifsCompatibles, type Fiche } from "./pilotage";

type Res<T = object> = ({ ok: true } & T) | { ok: false; erreur: string };
const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });

/** Tableau de bord direction : réservé aux RH (données salariales et individuelles sous-jacentes). */
export async function tableauDirection(db: Db, a: Acteur, ref: string, filtre: FiltreOrga = {}) {
  if (a.role !== "RH_ADMIN") return null;
  const l = (await db.select().from(collaborateurs)).filter((c) => correspond(c, filtre));
  const fiches: Fiche[] = l.map((c) => ({ id: c.idCollaborateur, codeService: c.codeService, typeContrat: c.typeContrat, dateEmbauche: c.dateEmbauche, dateNaissance: c.dateNaissance, dateSortie: c.dateSortie, dateFinContrat: c.dateFinContrat, statut: c.statut, salaireBrut: Number(c.salaireBrutMensuel), tauxTemps: Number(c.tauxTempsTravail) }));
  const abs = await db.select().from(demandesAbsence).where(and(eq(demandesAbsence.statut, "validee"), ne(demandesAbsence.type, "CP"), ne(demandesAbsence.type, "RTT"), gte(demandesAbsence.dateFin, ajouterJours(ref, -400)), lte(demandesAbsence.dateDebut, ref)));
  const param = await getParamPaie(db);
  const ids = new Set(l.map((c) => c.idCollaborateur));
  return calculerPilotage(fiches, abs.filter((x) => ids.has(x.idCollaborateur)).map((x) => ({ idCollaborateur: x.idCollaborateur, type: x.type, dateDebut: x.dateDebut, dateFin: x.dateFin })), ref, param.tauxPatronal);
}

/** Déclare la sortie d'un collaborateur (offboarding). Le dossier est conservé, le statut passe à « sorti » à partir de la date de sortie. */
export async function declarerSortie(db: Db, a: Acteur, id: number, dateSortie: string, motif: string, ref: string): Promise<Res> {
  if (a.role !== "RH_ADMIN") return echec("Action non autorisée.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateSortie)) return echec("Date de sortie invalide.");
  if (!(MOTIFS_SORTIE as readonly string[]).includes(motif)) return echec("Motif de sortie invalide.");
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, id));
  if (!c) return echec("Collaborateur introuvable.");
  if (c.statut === "sorti" || c.dateSortie) return echec("Une sortie est déjà déclarée pour ce collaborateur.");
  if (dateSortie < c.dateEmbauche) return echec("La date de sortie ne peut pas précéder la date d'embauche.");
  if (!motifsCompatibles(c.typeContrat).includes(motif)) return echec(`Motif « ${motif} » incompatible avec un contrat ${c.typeContrat} : choisissez parmi ${motifsCompatibles(c.typeContrat).join(", ")}.`);
  if (dateSortie > ajouterJours(ref, 730)) return echec("Date de sortie trop lointaine (2 ans maximum).");
  await db.update(collaborateurs).set({ dateSortie, motifSortie: motif, statut: dateSortie <= ref ? "sorti" : c.statut, modifieLe: new Date() }).where(eq(collaborateurs.idCollaborateur, id));
  await creerChecklistDepart(db, id, dateSortie, motif);
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "sortie_declaree", objet: String(id), detail: { dateSortie, motif } });
  return { ok: true };
}

export async function annulerSortie(db: Db, a: Acteur, id: number): Promise<Res> {
  if (a.role !== "RH_ADMIN") return echec("Action non autorisée.");
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, id));
  if (!c || !c.dateSortie) return echec("Aucune sortie déclarée.");
  await db.update(collaborateurs).set({ dateSortie: null, motifSortie: null, statut: "en_poste", modifieLe: new Date() }).where(eq(collaborateurs.idCollaborateur, id));
  await supprimerChecklistDepart(db, id);
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "sortie_annulee", objet: String(id), detail: { dateSortie: c.dateSortie } });
  return { ok: true };
}

/** Export CSV des indicateurs mensuels (tableur français : séparateur « ; », virgule décimale, BOM UTF-8). */
export async function exportPilotageCsv(db: Db, a: Acteur, ref: string): Promise<string | null> {
  const p = await tableauDirection(db, a, ref);
  if (!p) return null;
  const n = (x: number) => String(x).replace(".", ",");
  const lignes = ["mois;effectif;entrees;sorties;jours_absence;absenteisme_pct;masse_salariale_brute"];
  for (const x of p.serie) lignes.push([x.cle, x.effectif, x.entrees, x.sorties, n(Math.round(x.jourAbsence * 10) / 10), n(x.absenteisme), x.masse].join(";"));
  lignes.push("", "service;effectif;masse_brute_mensuelle;age_moyen;anciennete_moyenne;absenteisme_pct;departs_12_mois");
  for (const g of p.parService) lignes.push([csvTxtLocal(g.cle), g.n, g.masse, n(g.age), n(g.anciennete), n(g.absenteisme), g.departs].join(";"));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "pilotage_export_csv", objet: ref });
  return "﻿" + lignes.join("\r\n") + "\r\n";
}
const csvTxtLocal = (s: string) => { const v = /^[=+\-@\t\r]/.test(s) ? "'" + s : s; return /[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
