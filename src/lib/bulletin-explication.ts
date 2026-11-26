import type { ResultatReg } from "./paie-reglementaire";

/**
 * Explication du bulletin en langage simple (lot 74) : fonction pure, sans PDF, testable.
 * Elle sert à la page « Comprendre mon bulletin » ajoutée aux bulletins expliqués du coffre-fort et du dossier.
 */
export type EtapeExplication = { numero: number; titre: string; montant: number; texte: string };
export type RisqueExplique = { risque: string; salarie: number; employeur: number; aQuoiCaSert: string };
export type Explication = {
  netPaye: number; brut: number; coutEmployeur: number;
  partNet: number; partCotisations: number; partImpot: number; partAutres: number; // en % du brut, pour la barre de répartition
  etapes: EtapeExplication[]; risques: RisqueExplique[]; principauxElements: { libelle: string; montant: number }[];
  bonASavoir: string[];
};

/** À quoi sert chaque famille de cotisations, en une phrase. */
export const A_QUOI_CA_SERT: Record<string, string> = {
  "Santé": "Remboursement de vos soins (Sécurité sociale et mutuelle d'entreprise) et indemnités en cas d'arrêt maladie.",
  "Accidents du travail": "Prise en charge des accidents du travail et maladies professionnelles (payé par l'employeur seul).",
  "Retraite": "Vous ouvrez des droits pour votre future pension de retraite (régime de base et complémentaire).",
  "Famille": "Finance les allocations familiales (payé par l'employeur seul).",
  "Chômage": "Finance l'allocation chômage en cas de perte d'emploi (payé par l'employeur).",
  "Prévoyance": "Protection en cas d'invalidité ou de décès (garanties de l'entreprise).",
  "Autres contributions": "Contributions de l'employeur : formation professionnelle, logement, transport, dialogue social…",
  "Autres": "Autres contributions prévues par la loi ou la convention collective.",
  "CSG / CRDS": "Contributions qui financent la Sécurité sociale et le remboursement de la dette sociale.",
};

const r2 = (x: number) => Math.round(x * 100) / 100;
const pct = (x: number, total: number) => (total > 0 ? Math.round((x / total) * 1000) / 10 : 0);
const eur = (n: number) => `${n.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ")} €`;

export function expliquerBulletin(r: ResultatReg, o: { modePaiement?: "virement" | "cheque"; dateReglement?: string } = {}): Explication {
  const t = r.totaux;
  const avantImpot = r.netLignes.filter((l) => l.moment === "avant_impot").reduce((s, l) => s + l.montant, 0);
  const apresImpot = r.netLignes.filter((l) => l.moment === "apres_impot").reduce((s, l) => s + l.montant, 0);
  const avantagesNature = r.remuneration.filter((l) => /avantage en nature/i.test(l.libelle)).reduce((s, l) => s + l.montant, 0);
  // Ce qui sépare le brut du net payé, hors cotisations et impôt : titres-restaurant, avantages en nature, acomptes, saisies…
  const autres = r2(t.brut - t.cotisationsSalariales - t.pas - t.netAPayer);

  const parRisque = new Map<string, { s: number; e: number }>();
  for (const c of r.cotisations) {
    const x = parRisque.get(c.risque) ?? { s: 0, e: 0 };
    x.s += c.montantSal; x.e += c.montantPat; parRisque.set(c.risque, x);
  }
  const risques = [...parRisque.entries()].map(([risque, v]) => ({ risque, salarie: r2(v.s), employeur: r2(v.e), aQuoiCaSert: A_QUOI_CA_SERT[risque] ?? A_QUOI_CA_SERT.Autres }))
    .filter((x) => x.salarie > 0 || x.employeur > 0).sort((a, b) => b.salarie + b.employeur - (a.salarie + a.employeur));

  const principaux = [...r.remuneration].filter((l) => l.montant !== 0).sort((a, b) => Math.abs(b.montant) - Math.abs(a.montant)).slice(0, 5).map((l) => ({ libelle: l.libelle, montant: l.montant }));
  const taux = t.modePas === "aucun" ? "aucun prélèvement" : `taux de ${String(t.tauxPas).replace(".", ",")} %${t.modePas === "neutre" ? " (taux neutre, faute de taux transmis)" : ""}`;

  const etapes: EtapeExplication[] = [
    { numero: 1, titre: "Votre salaire brut", montant: t.brut, texte: `C'est votre rémunération avant toute retenue : salaire de base pour ${String(t.heures).replace(".", ",")} heures, plus les éléments du mois (heures supplémentaires, primes, absences déduites…).` },
    { numero: 2, titre: "Les cotisations salariales", montant: -t.cotisationsSalariales, texte: `Environ ${String(pct(t.cotisationsSalariales, t.brut)).replace(".", ",")} % de votre brut. Elles financent votre protection sociale : santé, retraite, prévoyance, CSG et CRDS. Elles ne sont pas perdues : elles vous ouvrent des droits.` },
    { numero: 3, titre: "Votre net avant impôt", montant: t.netAvantImpot, texte: `Brut moins cotisations${Math.abs(avantImpot) > 0.004 ? ", titres-restaurant et autres éléments" : ""}${avantagesNature > 0 ? ", avantages en nature déjà reçus" : ""}. C'est la somme qui sert de référence pour comparer deux salaires.` },
    { numero: 4, titre: "Le prélèvement à la source", montant: -t.pas, texte: `L'impôt sur le revenu est retenu par l'employeur et reversé à l'administration fiscale (${taux}, appliqué au net imposable de ${eur(t.netImposable)}). Votre taux se change sur impots.gouv.fr, jamais auprès de la RH.` },
    { numero: 5, titre: "Ce que vous recevez", montant: t.netAPayer, texte: `${Math.abs(apresImpot) > 0.004 ? "Après les retenues du mois (acompte, prêt, saisie…), c'est" : "C'est"} la somme versée ${o.modePaiement === "cheque" ? "par chèque" : "sur votre compte bancaire"}${o.dateReglement ? ` le ${o.dateReglement}` : " en fin de mois"}.` },
  ];

  const bonASavoir = [
    `Votre employeur paie aussi ${eur(t.cotisationsPatronales)} de cotisations patronales : votre emploi lui coûte ${eur(t.coutEmployeur)} au total ce mois-ci.`,
    `Le montant net social (${eur(t.netSocial)}) est celui à déclarer pour la prime d'activité ou le RSA.`,
    `Congés payés : ${String(r.compteurs.soldeCp).replace(".", ",")} jour(s) disponibles · RTT : ${String(r.compteurs.soldeRtt).replace(".", ",")} jour(s).`,
    "Conservez vos bulletins sans limitation de durée : ils prouvent vos droits à la retraite. Ils restent disponibles dans votre coffre-fort numérique, même après votre départ.",
    "Une question sur ce bulletin ? Écrivez à la RH depuis le portail (rubrique Demandes) ou prenez rendez-vous.",
  ];

  return {
    netPaye: t.netAPayer, brut: t.brut, coutEmployeur: t.coutEmployeur,
    partNet: pct(t.netAPayer, t.brut), partCotisations: pct(t.cotisationsSalariales, t.brut), partImpot: pct(t.pas, t.brut), partAutres: pct(Math.max(0, autres), t.brut),
    etapes, risques, principauxElements: principaux, bonASavoir,
  };
}
