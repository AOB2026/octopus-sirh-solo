import { eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { coffreComptes, coffreDocuments, collaborateurs, journalAudit, paieDossiers, utilisateurs } from "@/db/schema";
import type { Acteur } from "./gta-db";
import { COMPTES_DEMO_COFFRE, ouvrirCoffreDirect } from "./coffre-db";
import { genererBulletinRegPdf } from "./bulletin-reg-pdf";
import { CUMULS_VIDES, VARIABLES_REG_VIDES, calculerBulletinReg, categorieDe, type Categorie, type Cumuls, type SalarieReg } from "./paie-reglementaire";
import { construireCalendrier } from "./calendrier-paie";
import { getEntreprise } from "./parametres";
import { getEntreprisePaie, getParamReg } from "./paie-reg-db";
import { adresseDe } from "./bulletin-explique-db";
import { dernierJour, libelleMois, premierJour } from "./paie";

const N = (x: unknown) => Number(x ?? 0);

/** Les n mois complets qui précèdent la date de référence (du plus ancien au plus récent). */
export function moisPrecedents(ref: string, n: number): { annee: number; mois: number }[] {
  let a = Number(ref.slice(0, 4)), m = Number(ref.slice(5, 7));
  const out: { annee: number; mois: number }[] = [];
  for (let i = 0; i < n; i++) { m--; if (m === 0) { m = 12; a--; } out.unshift({ annee: a, mois: m }); }
  return out;
}

/**
 * Lot 80 : bulletins de paie de démonstration dans le coffre-fort des comptes de démonstration (administrateur RH, manager,
 * salariés). Calculés par le moteur complet et imprimés au nouveau modèle ; déposés UNIQUEMENT dans le coffre (aucune période
 * de paie ni écriture comptable créée). Idempotent : un bulletin par mois et par compte, tracé au journal.
 */
export async function deposerBulletinsDemo(db: Db, ref: string, nbMois = 3, emails: string[] = COMPTES_DEMO_COFFRE): Promise<number> {
  const us = await db.select().from(utilisateurs).where(inArray(utilisateurs.email, emails));
  const p = await getParamReg(db), entreprise = await getEntreprise(db), emp = await getEntreprisePaie(db);
  const cibles = moisPrecedents(ref, nbMois);
  let n = 0;
  for (const u of us) {
    if (u.idCollaborateur === null) continue;
    const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, u.idCollaborateur));
    if (!c) continue;
    let [compte] = await db.select().from(coffreComptes).where(eq(coffreComptes.idCollaborateur, c.idCollaborateur));
    if (!compte) {
      const r = await ouvrirCoffreDirect(db, { idUtilisateur: u.id, idCollaborateur: c.idCollaborateur, role: u.role as Acteur["role"] });
      if (!r.ok) continue;
      [compte] = await db.select().from(coffreComptes).where(eq(coffreComptes.idCollaborateur, c.idCollaborateur));
    }
    if (!compte?.actif) continue;
    const deja = new Set((await db.select({ s: coffreDocuments.source }).from(coffreDocuments).where(eq(coffreDocuments.idCompte, compte.id))).map((x) => x.s));
    const [dos] = await db.select().from(paieDossiers).where(eq(paieDossiers.idCollaborateur, c.idCollaborateur));
    const categorie = (dos?.categorie as Categorie) || categorieDe(c.typeContrat, c.niveauClassification);
    const salarie: SalarieReg = {
      id: c.idCollaborateur, categorie, typeContrat: c.typeContrat, salaireBase: N(c.salaireBrutMensuel), tauxTemps: N(c.tauxTempsTravail) || 1,
      dateEmbauche: c.dateEmbauche, dateFinContrat: c.dateFinContrat, dateSortie: c.dateSortie,
      mutuelle: categorie === "apprenti" || categorie === "stagiaire" ? "dispense" : "affilie", prevoyance: true,
      pas: dos?.pasMode ? { mode: dos.pasMode as SalarieReg["pas"]["mode"], taux: N(dos.pasTaux) } : { mode: "neutre", taux: 0 },
      abonnementTransport: 0, tickets: categorie !== "stagiaire", soldeCp: N(c.soldeCp), soldeRtt: N(c.soldeRtt),
    };
    // Cumuls : calcul de janvier jusqu'au dernier mois déposé (les cumuls annuels du bulletin restent cohérents)
    const premier = cibles[0], dernier = cibles[cibles.length - 1];
    const parcours: { annee: number; mois: number }[] = [];
    for (let an = premier.annee, mo = 1; an < dernier.annee || (an === dernier.annee && mo <= dernier.mois); mo === 12 ? (an++, mo = 1) : mo++) parcours.push({ annee: an, mois: mo });
    let cumuls: Cumuls = CUMULS_VIDES, anneeCumul = 0;
    for (const x of parcours) {
      if (x.annee !== anneeCumul) { cumuls = CUMULS_VIDES; anneeCumul = x.annee; }
      const debut = premierJour(x.annee, x.mois), fin = dernierJour(x.annee, x.mois);
      if (c.dateEmbauche > fin) continue;
      const r = calculerBulletinReg({ annee: x.annee, mois: x.mois, debut, fin, salarie, recurrents: [], variables: { ...VARIABLES_REG_VIDES, maladie: { ...VARIABLES_REG_VIDES.maladie }, lignes: [] }, cumuls }, p);
      cumuls = r.cumuls;
      const source = `bulletin-demo:${x.annee}-${String(x.mois).padStart(2, "0")}`;
      if (!cibles.some((k) => k.annee === x.annee && k.mois === x.mois) || deja.has(source)) continue;
      const calendrier = construireCalendrier({ annee: x.annee, mois: x.mois, dateEntree: c.dateEmbauche, dateSortie: c.dateSortie ?? null, affichage: p.calendrier?.affichage ?? "toujours", cycle: null, absences: [] });
      const pdf = await genererBulletinRegPdf({
        libellePeriode: libelleMois(x.annee, x.mois), debut, fin, idCollaborateur: c.idCollaborateur, prenom: c.prenom, nom: c.nom, poste: c.intitulePoste,
        classification: c.niveauClassification, typeContrat: c.typeContrat, service: c.codeService, dateEmbauche: c.dateEmbauche, categorie, tauxTemps: salarie.tauxTemps,
        numeroSecu: dos?.numeroSecu ?? "", iban: dos?.iban ?? "", modePaiement: (dos?.modePaiement as "virement" | "cheque") ?? "virement", resultat: r, calendrier, adresse: await adresseDe(db, c.idCollaborateur),
      }, entreprise, emp);
      await db.insert(coffreDocuments).values({ idCompte: compte.id, source, categorie: "bulletin", titre: `Bulletin de paie ${libelleMois(x.annee, x.mois)}`,
        nomFichier: `Bulletin ${x.annee}-${String(x.mois).padStart(2, "0")} - ${c.prenom} ${c.nom}.pdf`.replace(/[\\/"]/g, "_"), typeMime: "application/pdf", contenu: Buffer.from(pdf), dateDocument: fin }).onConflictDoNothing();
      n++;
    }
  }
  if (n) await db.insert(journalAudit).values({ idUtilisateur: null, action: "coffres_demo_bulletins", objet: String(n), detail: { emails, mois: cibles } });
  return n;
}
