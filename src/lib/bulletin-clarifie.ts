import type { Ligne } from "./paie";
import type { Cumuls, LigneCotis, LigneNet, LigneRemu, ResultatReg } from "./paie-reglementaire";

/** Bulletin du moteur SIMPLIFIÉ, tel qu'il a été figé à la validation (montants officiels). */
export type BulletinSimplifie = {
  annee: number; mois: number; lignes: Ligne[]; brut: number; cotisationsSalariales: number; mutuelle: number; netAPayer: number;
  cotisationsPatronales: number; coutEmployeur: number; tauxTemps: number; soldeCp: number; soldeRtt: number; cumuls: Cumuls;
};

const r2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Convertit un bulletin du moteur simplifié dans la structure du bulletin complet, pour l'imprimer au format « clarifié »
 * (nouveau modèle) sans changer un centime : les montants sont repris tels qu'ils ont été validés.
 */
export function resultatDepuisSimplifie(b: BulletinSimplifie): ResultatReg {
  const remuneration: LigneRemu[] = b.lignes.filter((l) => l.sens === "gain" || l.code === "ABS").map((l) => ({
    code: l.code, libelle: l.libelle, montant: l.montant, soumis: true,
    quantite: l.code === "HS" || l.code === "ABS" ? l.base : l.code === "ANC" ? l.base : null,
    taux: l.code === "HS" ? l.taux : l.code === "ANC" ? l.taux : null,
  }));
  const tauxSal = b.lignes.find((l) => l.code === "COTS")?.taux ?? (b.brut ? r2((b.cotisationsSalariales / b.brut) * 100) : 0);
  const tauxPat = b.brut ? r2((b.cotisationsPatronales / b.brut) * 100) : 0;
  const cotisations: LigneCotis[] = [{
    code: "FORFAIT", libelle: "Cotisations sociales (taux forfaitaire de la simulation)", risque: "Autres", organisme: "URSSAF",
    baseSal: b.brut, baseSalMontant: b.brut, tauxSal, montantSal: b.cotisationsSalariales, basePat: b.brut, tauxPat, montantPat: b.cotisationsPatronales, deductible: false,
  }];
  const netSocial = r2(b.brut - b.cotisationsSalariales);
  const netLignes: LigneNet[] = b.mutuelle ? [{ code: "MUT", libelle: "Mutuelle (part salariale)", quantite: null, taux: null, montant: -b.mutuelle, moment: "avant_impot" }] : [];
  const tr = b.lignes.find((l) => l.code === "TR");
  return {
    annee: b.annee, mois: b.mois, remuneration, cotisations, netLignes,
    totaux: {
      brut: b.brut, assiettePlafonnee: b.brut, plafondEffectif: 0, cotisationsSalariales: b.cotisationsSalariales, cotisationsPatronales: b.cotisationsPatronales,
      reductionRgdu: 0, coefficientRgdu: 0, deductionHsPatronale: 0, reductionHsSalariale: 0,
      netAvantImpot: b.netAPayer, netImposable: netSocial, netSocial, tauxPas: 0, modePas: "aucun", pas: 0, retenuesApresImpot: 0, netAPayer: b.netAPayer,
      coutEmployeur: b.coutEmployeur, heures: r2(151.67 * b.tauxTemps), partEmployeurTickets: tr?.montant ?? 0, partEmployeurMutuelle: 0, ticketsNombre: tr?.base ?? 0, exoHsMois: 0,
    },
    cumuls: b.cumuls, compteurs: { soldeCp: b.soldeCp, soldeRtt: b.soldeRtt }, alertes: [],
  };
}
