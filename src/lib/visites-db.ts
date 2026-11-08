import { and, asc, desc, eq, ne } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, journalAudit, visitesMedicales } from "@/db/schema";
import { lireDate } from "./import-csv";
import type { Acteur, Resultat } from "./gta-db";
import { TYPES_VISITE, etatVisite, type EtatVisite, type TypeVisite } from "./visites";

const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });

export async function enregistrerVisite(db: Db, a: Acteur, idCollaborateur: number, date: string, type: string, ref: string): Promise<Resultat> {
  if (a.role !== "RH_ADMIN") return echec("Seuls les RH peuvent enregistrer une visite médicale.");
  if (!(TYPES_VISITE as readonly string[]).includes(type)) return echec("Type de visite inconnu.");
  const d = lireDate(date);
  if (!d) return echec("La date de visite n'est pas valide.");
  if (d > ref) return echec("La date de visite ne peut pas être dans le futur : saisissez la visite une fois réalisée.");
  if (d < "1990-01-01") return echec("La date de visite est trop ancienne.");
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idCollaborateur));
  if (!c) return echec("Collaborateur introuvable.");
  if (c.typeContrat === "Freelance") return echec("Un freelance n'est pas suivi par la médecine du travail de l'entreprise.");
  if (d < c.dateNaissance) return echec("La visite ne peut pas précéder la naissance.");
  const deja = await db.select().from(visitesMedicales).where(and(eq(visitesMedicales.idCollaborateur, idCollaborateur), eq(visitesMedicales.dateVisite, d)));
  if (deja.length) return echec("Une visite est déjà enregistrée à cette date pour ce collaborateur.");
  const [v] = await db.insert(visitesMedicales).values({ idCollaborateur, dateVisite: d, type, idSaisisseur: a.idUtilisateur }).returning({ id: visitesMedicales.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "visite_medicale_enregistree", objet: String(v.id), detail: { idCollaborateur, date: d, type } });
  return { ok: true };
}

export type LigneVisite = { idCollaborateur: number; nom: string; prenom: string; service: string; poste: string; dateNaissance: string; etat: EtatVisite };
const ORDRE = { jamais: 0, en_retard: 1, a_planifier: 2, a_jour: 3 } as const;

/** Suivi de toutes les personnes concernées (hors freelances), avec la dernière visite connue. Réservé aux RH. */
export async function suiviVisites(db: Db, a: Acteur, ref: string): Promise<LigneVisite[] | null> {
  if (a.role !== "RH_ADMIN") return null;
  const personnes = await db.select().from(collaborateurs).where(and(eq(collaborateurs.statut, "en_poste"), ne(collaborateurs.typeContrat, "Freelance")));
  const visites = await db.select().from(visitesMedicales).orderBy(desc(visitesMedicales.dateVisite), desc(visitesMedicales.id));
  const derniere = new Map<number, { date: string; type: TypeVisite }>();
  for (const v of visites) if (!derniere.has(v.idCollaborateur)) derniere.set(v.idCollaborateur, { date: v.dateVisite, type: v.type as TypeVisite });
  return personnes.map((c) => ({ idCollaborateur: c.idCollaborateur, nom: c.nom, prenom: c.prenom, service: c.codeService, poste: c.intitulePoste, dateNaissance: c.dateNaissance, etat: etatVisite(derniere.get(c.idCollaborateur) ?? null, ref) }))
    .sort((x, y) => ORDRE[x.etat.statut] - ORDRE[y.etat.statut] || (x.etat.echeance ?? "").localeCompare(y.etat.echeance ?? "") || x.nom.localeCompare(y.nom));
}

const frd = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");
const txt = (s: string) => { const t = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

/** Liste pour la médecine du travail : personnes jamais suivies, en retard ou à planifier dans les 90 jours. */
export async function exportVisitesCsv(db: Db, a: Acteur, ref: string): Promise<string | null> {
  const l = await suiviVisites(db, a, ref);
  if (!l) return null;
  const aVoir = l.filter((x) => x.etat.statut !== "a_jour");
  const lignes = ["matricule;nom;prenom;date_naissance;service;poste;derniere_visite;type_derniere_visite;echeance;situation"];
  const sit = { jamais: "aucune visite enregistrée", en_retard: "en retard", a_planifier: "à planifier", a_jour: "à jour" } as const;
  for (const x of aVoir) lignes.push([x.idCollaborateur, txt(x.nom), txt(x.prenom), frd(x.dateNaissance), txt(x.service), txt(x.poste), frd(x.etat.derniere), x.etat.type ?? "", frd(x.etat.echeance), sit[x.etat.statut]].join(";"));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "visites_export_csv", detail: { lignes: aVoir.length } });
  return "﻿" + lignes.join("\r\n") + "\r\n";
}

export async function historiqueVisites(db: Db, a: Acteur, idCollaborateur: number) {
  if (a.role !== "RH_ADMIN") return [];
  return db.select().from(visitesMedicales).where(eq(visitesMedicales.idCollaborateur, idCollaborateur)).orderBy(desc(visitesMedicales.dateVisite));
}
export { asc };
