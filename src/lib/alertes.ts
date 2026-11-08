import { ajouterJours } from "./gta";

/** Moteur d'alertes ADP : calcul pur à partir des données collaborateur et d'une date de référence. */

export type TypeAlerte = "fin_contrat" | "contrat_echu" | "fin_essai" | "anciennete";
export type Urgence = "rouge" | "orange" | "vert";

export const LIBELLE_TYPE: Record<TypeAlerte, string> = {
  fin_contrat: "Fin de contrat", contrat_echu: "Contrat échu", fin_essai: "Fin de période d'essai", anciennete: "Anniversaire d'ancienneté",
};

/** Contrats à terme : une date de fin est attendue. */
const CONTRATS_A_TERME = ["CDD", "Stage", "Alternance", "Freelance"];
/** Anniversaire d'ancienneté : salariés uniquement (ni stagiaires ni prestataires). */
const CONTRATS_ANCIENNETE = ["CDI", "CDD", "Alternance"];

export const PARAMETRES_ALERTES = {
  paliersFinContrat: 60,       // jours : l'alerte apparaît dans les 60 jours (puis 30, 15 via la couleur)
  echuMaxJours: 90,            // un contrat échu depuis plus de 90 jours n'est plus signalé
  essaiFenetreJours: 30,       // alerte dans les 30 jours avant la fin de période d'essai
  ancienneteFenetreJours: 60,
  paliersAnciennete: [1, 5, 10, 15, 20],
  // Durée de la période d'essai en mois, selon la classification (valeurs du cahier des charges, hypothèse pour « Cadre confirmé » et « Cadre dirigeant »).
  essaiMois: { Employé: 2, TAM: 3, Cadre: 4 } as Record<string, number>,
};

export type PersonneAlerte = {
  idCollaborateur: number; nom: string; prenom: string; codeService: string; typeContrat: string;
  niveauClassification: string; dateEmbauche: string; dateFinContrat: string | null; statut?: string;
};

export type Alerte = {
  cle: string;               // identifiant stable : type + personne + date d'échéance
  type: TypeAlerte;
  idCollaborateur: number;
  personne: string;
  service: string;
  echeance: string;          // AAAA-MM-JJ
  joursRestants: number;     // négatif si dépassé
  urgence: Urgence;
  detail: string;
};

const diffJours = (a: string, b: string) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000);

/** Rouge à moins de 15 jours, orange à moins de 30, vert sinon. */
export function urgenceDe(joursRestants: number): Urgence {
  return joursRestants < 15 ? "rouge" : joursRestants < 30 ? "orange" : "vert";
}

/** Ajoute des mois en conservant le jour, ou le dernier jour du mois si besoin (31 janvier + 1 mois = 28 février). */
export function ajouterMois(iso: string, n: number): string {
  const [a, m, j] = iso.split("-").map(Number);
  const total = a * 12 + (m - 1) + n;
  const an = Math.floor(total / 12), mois = (total % 12) + 1;
  const dernier = new Date(Date.UTC(an, mois, 0)).getUTCDate();
  return `${String(an).padStart(4, "0")}-${String(mois).padStart(2, "0")}-${String(Math.min(j, dernier)).padStart(2, "0")}`;
}

export function familleClassification(niveau: string): "Employé" | "TAM" | "Cadre" | null {
  if (/^employ[ée]/i.test(niveau)) return "Employé";
  if (/^TAM/i.test(niveau)) return "TAM";
  if (/^cadre/i.test(niveau)) return "Cadre";
  return null;
}

export function finPeriodeEssai(p: Pick<PersonneAlerte, "typeContrat" | "niveauClassification" | "dateEmbauche">): string | null {
  if (p.typeContrat !== "CDI") return null;
  const f = familleClassification(p.niveauClassification);
  return f ? ajouterMois(p.dateEmbauche, PARAMETRES_ALERTES.essaiMois[f]) : null;
}

const ORDRE: Record<Urgence, number> = { rouge: 0, orange: 1, vert: 2 };

export function genererAlertes(personnes: PersonneAlerte[], ref: string): Alerte[] {
  const out: Alerte[] = [];
  const P = PARAMETRES_ALERTES;
  for (const p of personnes) {
    if (p.statut === "sorti") continue;
    const base = { idCollaborateur: p.idCollaborateur, personne: `${p.prenom} ${p.nom}`, service: p.codeService };
    const ajouter = (type: TypeAlerte, echeance: string, urgence: Urgence, detail: string) =>
      out.push({ ...base, cle: `${type}:${p.idCollaborateur}:${echeance}`, type, echeance, joursRestants: diffJours(ref, echeance), urgence, detail });

    // 1. Fin de contrat à terme
    if (CONTRATS_A_TERME.includes(p.typeContrat) && p.dateFinContrat) {
      const j = diffJours(ref, p.dateFinContrat);
      if (j >= 0 && j <= P.paliersFinContrat) ajouter("fin_contrat", p.dateFinContrat, urgenceDe(j), `${p.typeContrat} qui se termine`);
      else if (j < 0 && j >= -P.echuMaxJours) ajouter("contrat_echu", p.dateFinContrat, "rouge", `${p.typeContrat} échu depuis ${-j} jour${-j > 1 ? "s" : ""} : à régulariser`);
    }
    // 2. Fin de période d'essai (CDI)
    const essai = finPeriodeEssai(p);
    if (essai) {
      const j = diffJours(ref, essai);
      if (j >= 0 && j <= P.essaiFenetreJours) ajouter("fin_essai", essai, urgenceDe(j), `Période d'essai de ${P.essaiMois[familleClassification(p.niveauClassification)!]} mois (${p.niveauClassification})`);
    }
    // 3. Anniversaires d'ancienneté
    if (CONTRATS_ANCIENNETE.includes(p.typeContrat)) {
      for (const n of P.paliersAnciennete) {
        const anniv = ajouterMois(p.dateEmbauche, 12 * n);
        const j = diffJours(ref, anniv);
        if (j >= 0 && j <= P.ancienneteFenetreJours) ajouter("anciennete", anniv, urgenceDe(j), `${n} an${n > 1 ? "s" : ""} d'ancienneté`);
      }
    }
  }
  return out.sort((a, b) => ORDRE[a.urgence] - ORDRE[b.urgence] || a.joursRestants - b.joursRestants || a.personne.localeCompare(b.personne));
}

export { ajouterJours };
