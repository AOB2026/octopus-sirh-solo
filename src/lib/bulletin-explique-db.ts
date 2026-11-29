import { and, eq, lte } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, infosPersonnelles, journalAudit, paieBulletins, paieDossiers, paiePeriodes } from "@/db/schema";
import type { Acteur } from "./gta-db";
import { genererBulletinRegPdf } from "./bulletin-reg-pdf";
import { categorieDe, type Categorie, type ResultatReg } from "./paie-reglementaire";
import type { CalendrierPaie } from "./calendrier-paie";
import { getEntreprise } from "./parametres";
import { getEntreprisePaie } from "./paie-reg-db";
import { dernierJour, libelleMois, premierJour, type Ligne } from "./paie";
import { resultatDepuisSimplifie } from "./bulletin-clarifie";

const N = (x: unknown) => Number(x ?? 0);

/** Adresse postale du salarié (informations personnelles) pour le bloc destinataire du bulletin. */
export async function adresseDe(db: Db, idCollaborateur: number) {
  const [ip] = await db.select().from(infosPersonnelles).where(eq(infosPersonnelles.idCollaborateur, idCollaborateur));
  return ip?.adresse ? { ligne: ip.adresse, codePostal: ip.codePostal ?? "", ville: ip.ville ?? "" } : null;
}

/**
 * Bulletin au format clarifié (nouveau modèle, lots 74 et 80), reconstruit à partir du bulletin figé à la validation : montants
 * identiques au bulletin officiel. Moteur complet : détail figé ; moteur simplifié : lignes converties sans recalcul.
 * Option « explication » : page « Comprendre mon bulletin » en plus.
 */
export async function bulletinClarifie(db: Db, idBulletin: number, o: { explication?: boolean; rectificatif?: number } = {}): Promise<{ pdf: Uint8Array; titre: string; nomFichier: string; date: string; idCollaborateur: number } | null> {
  const [b] = await db.select().from(paieBulletins).where(eq(paieBulletins.id, idBulletin));
  if (!b) return null;
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, b.idPeriode));
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, b.idCollaborateur));
  if (!p || !c) return null;
  const [dos] = await db.select().from(paieDossiers).where(eq(paieDossiers.idCollaborateur, c.idCollaborateur));
  let detail: ResultatReg & { calendrier?: CalendrierPaie };
  if (b.moteur === "complet") {
    if (!b.detail) return null;
    detail = b.detail as ResultatReg & { calendrier?: CalendrierPaie };
  } else {
    // Cumuls de l'année : somme des bulletins simplifiés validés du 1er janvier jusqu'à ce mois inclus
    const annee = await db.select({ brut: paieBulletins.brutTotal, net: paieBulletins.netAPayer, cs: paieBulletins.cotisationsSalariales, cp: paieBulletins.cotisationsPatronales, cout: paieBulletins.coutEmployeur, mois: paiePeriodes.mois })
      .from(paieBulletins).innerJoin(paiePeriodes, eq(paiePeriodes.id, paieBulletins.idPeriode)).where(and(eq(paieBulletins.idCollaborateur, c.idCollaborateur), eq(paiePeriodes.annee, p.annee), lte(paiePeriodes.mois, p.mois)));
    const s = (f: (x: (typeof annee)[number]) => unknown) => Math.round(annee.reduce((t, x) => t + N(f(x)), 0) * 100) / 100;
    const cumuls = { brut: s((x) => x.brut), netImposable: Math.round((s((x) => x.brut) - s((x) => x.cs)) * 100) / 100, netAPayer: s((x) => x.net), pas: 0, heures: Math.round(151.67 * N(c.tauxTempsTravail) * annee.length * 100) / 100, exoHs: 0, coutEmployeur: s((x) => x.cout), cotisationsSalariales: s((x) => x.cs), cotisationsPatronales: s((x) => x.cp) };
    detail = resultatDepuisSimplifie({ annee: p.annee, mois: p.mois, lignes: (b.lignes ?? []) as Ligne[], brut: N(b.brutTotal), cotisationsSalariales: N(b.cotisationsSalariales), mutuelle: N(b.mutuelle), netAPayer: N(b.netAPayer),
      cotisationsPatronales: N(b.cotisationsPatronales), coutEmployeur: N(b.coutEmployeur), tauxTemps: N(c.tauxTempsTravail), soldeCp: N(c.soldeCp), soldeRtt: N(c.soldeRtt), cumuls });
  }
  const debut = premierJour(p.annee, p.mois), fin = dernierJour(p.annee, p.mois);
  const categorie = ((dos?.categorie as Categorie) || categorieDe(c.typeContrat, b.classification ?? c.niveauClassification));
  const libelle = libelleMois(p.annee, p.mois) + (o.rectificatif ? ` - rectificatif n° ${o.rectificatif} (annule et remplace)` : "");
  const pdf = await genererBulletinRegPdf({
    libellePeriode: libelle, debut, fin, idCollaborateur: c.idCollaborateur, prenom: c.prenom, nom: c.nom, poste: c.intitulePoste,
    classification: b.classification ?? c.niveauClassification, typeContrat: c.typeContrat, service: b.codeService ?? c.codeService, dateEmbauche: c.dateEmbauche,
    categorie, tauxTemps: N(c.tauxTempsTravail), numeroSecu: dos?.numeroSecu ?? "", iban: dos?.iban ?? "", modePaiement: (dos?.modePaiement as "virement" | "cheque") ?? "virement",
    resultat: detail, calendrier: detail.calendrier, adresse: await adresseDe(db, c.idCollaborateur),
  }, await getEntreprise(db), await getEntreprisePaie(db), { explication: o.explication });
  const mm = String(p.mois).padStart(2, "0");
  const titre = o.explication ? `Bulletin expliqué ${libelleMois(p.annee, p.mois)}` : `Bulletin ${libelleMois(p.annee, p.mois)}`;
  const nom = o.explication ? `Bulletin explique ${p.annee}-${mm} - ${c.prenom} ${c.nom}.pdf` : `Bulletin ${p.annee}-${mm} - ${c.prenom} ${c.nom}${o.rectificatif ? ` - rectificatif ${o.rectificatif}` : ""}.pdf`;
  return { pdf, titre, nomFichier: nom.replace(/[\\/"]/g, "_"), date: fin, idCollaborateur: c.idCollaborateur };
}

/** Bulletin expliqué (lot 74) : nouveau modèle + page « Comprendre mon bulletin ». */
export const bulletinExplique = (db: Db, idBulletin: number) => bulletinClarifie(db, idBulletin, { explication: true });

/**
 * Document « bulletin de paie » à servir au nouveau modèle (lot 80) : si le document est le bulletin officiel d'un mois,
 * le PDF est régénéré au format clarifié avec les montants figés. Sinon (bulletin annulé et remplacé, autre document) : null.
 */
export async function pdfBulletinNouveauModele(db: Db, idDocument: number, nomFichier: string): Promise<Uint8Array | null> {
  const [b] = await db.select({ id: paieBulletins.id }).from(paieBulletins).where(eq(paieBulletins.idDocument, idDocument));
  if (!b) return null;
  try {
    const rect = /rectificatif (\d+)/.exec(nomFichier);
    return (await bulletinClarifie(db, b.id, { rectificatif: rect ? Number(rect[1]) : undefined }))?.pdf ?? null;
  } catch { return null; } // en cas d'échec, le PDF archivé est servi tel quel
}

/** Téléchargement depuis le dossier : la RH, ou le salarié pour ses propres bulletins. Même réponse si inexistant ou interdit. */
export async function bulletinExpliquePour(db: Db, a: Acteur, idBulletin: number) {
  const [b] = await db.select({ idCollaborateur: paieBulletins.idCollaborateur }).from(paieBulletins).where(eq(paieBulletins.id, idBulletin));
  if (!b || !(a.role === "RH_ADMIN" || a.idCollaborateur === b.idCollaborateur)) return null;
  const x = await bulletinExplique(db, idBulletin);
  if (x) await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "bulletin_explique_telecharge", objet: String(idBulletin) });
  return x;
}
