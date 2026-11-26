import { eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, infosPersonnelles, journalAudit, paieBulletins, paieDossiers, paiePeriodes } from "@/db/schema";
import type { Acteur } from "./gta-db";
import { genererBulletinRegPdf } from "./bulletin-reg-pdf";
import { categorieDe, type Categorie, type ResultatReg } from "./paie-reglementaire";
import type { CalendrierPaie } from "./calendrier-paie";
import { getEntreprise } from "./parametres";
import { getEntreprisePaie } from "./paie-reg-db";
import { dernierJour, libelleMois, premierJour } from "./paie";

const N = (x: unknown) => Number(x ?? 0);

/** Adresse postale du salarié (informations personnelles) pour le bloc destinataire du bulletin. */
export async function adresseDe(db: Db, idCollaborateur: number) {
  const [ip] = await db.select().from(infosPersonnelles).where(eq(infosPersonnelles.idCollaborateur, idCollaborateur));
  return ip?.adresse ? { ligne: ip.adresse, codePostal: ip.codePostal ?? "", ville: ip.ville ?? "" } : null;
}

/**
 * Bulletin expliqué (lot 74) : bulletin au format clarifié + page « Comprendre mon bulletin », reconstruit à partir du détail
 * figé au moment de la validation (montants identiques au bulletin officiel). Seulement pour le moteur complet.
 */
export async function bulletinExplique(db: Db, idBulletin: number): Promise<{ pdf: Uint8Array; titre: string; nomFichier: string; date: string; idCollaborateur: number } | null> {
  const [b] = await db.select().from(paieBulletins).where(eq(paieBulletins.id, idBulletin));
  if (!b || b.moteur !== "complet" || !b.detail) return null;
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, b.idPeriode));
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, b.idCollaborateur));
  if (!p || !c) return null;
  const [dos] = await db.select().from(paieDossiers).where(eq(paieDossiers.idCollaborateur, c.idCollaborateur));
  const detail = b.detail as ResultatReg & { calendrier?: CalendrierPaie };
  const debut = premierJour(p.annee, p.mois), fin = dernierJour(p.annee, p.mois);
  const categorie = ((dos?.categorie as Categorie) || categorieDe(c.typeContrat, b.classification ?? c.niveauClassification));
  const pdf = await genererBulletinRegPdf({
    libellePeriode: libelleMois(p.annee, p.mois), debut, fin, idCollaborateur: c.idCollaborateur, prenom: c.prenom, nom: c.nom, poste: c.intitulePoste,
    classification: b.classification ?? c.niveauClassification, typeContrat: c.typeContrat, service: b.codeService ?? c.codeService, dateEmbauche: c.dateEmbauche,
    categorie, tauxTemps: N(c.tauxTempsTravail), numeroSecu: dos?.numeroSecu ?? "", iban: dos?.iban ?? "", modePaiement: (dos?.modePaiement as "virement" | "cheque") ?? "virement",
    resultat: detail, calendrier: detail.calendrier, adresse: await adresseDe(db, c.idCollaborateur),
  }, await getEntreprise(db), await getEntreprisePaie(db), { explication: true });
  const mm = String(p.mois).padStart(2, "0");
  return { pdf, titre: `Bulletin expliqué ${libelleMois(p.annee, p.mois)}`, nomFichier: `Bulletin explique ${p.annee}-${mm} - ${c.prenom} ${c.nom}.pdf`.replace(/[\\/"]/g, "_"), date: fin, idCollaborateur: c.idCollaborateur };
}

/** Téléchargement depuis le dossier : la RH, ou le salarié pour ses propres bulletins. Même réponse si inexistant ou interdit. */
export async function bulletinExpliquePour(db: Db, a: Acteur, idBulletin: number) {
  const [b] = await db.select({ idCollaborateur: paieBulletins.idCollaborateur }).from(paieBulletins).where(eq(paieBulletins.id, idBulletin));
  if (!b || !(a.role === "RH_ADMIN" || a.idCollaborateur === b.idCollaborateur)) return null;
  const x = await bulletinExplique(db, idBulletin);
  if (x) await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "bulletin_explique_telecharge", objet: String(idBulletin) });
  return x;
}
