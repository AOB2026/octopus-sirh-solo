import { cle, lireCompetences } from "./competences";

/**
 * IA Talents (lot 78) : moteur de correspondance EXPLICABLE entre une offre (et la fiche de poste de sa position) et les salariés.
 * Aucun appel à un service d'IA externe : chaque point du score est justifié et affiché, pour que la RH garde la décision
 * (pas de décision automatisée au sens de l'article 22 du RGPD ; l'outil propose, la RH choisit).
 *
 * Score sur 100 :
 *  - compétences requises détenues (offre + fiche de poste) ........... 50
 *  - entretiens : dernière note globale du manager (1 à 4) .............. 20
 *  - potentiel (matrice 9-box, 1 à 3) .................................. 10
 *  - souhaits d'évolution exprimés en entretien en lien avec le poste ... 10
 *  - proximité métier : même service, mots communs de l'intitulé ........ 10
 */
export type ProfilInterne = {
  id: number; nom: string; prenom: string; service: string; poste: string; classification: string; typeContrat: string;
  competences: string[]; noteEntretien: number | null; anneeEntretien: number | null; potentiel: number | null; souhaits: string;
};
export type Besoin = { intitule: string; service: string; competences: string[] };
export type Correspondance = {
  profil: ProfilInterne; score: number; communes: string[]; manquantes: string[];
  detail: { competences: number; entretien: number; potentiel: number; souhaits: number; proximite: number };
  raisons: string[]; entretienPositif: boolean;
};
export const SEUIL_RESSOURCE = 60;
export const LIBELLE_NOTE: Record<number, string> = { 1: "insuffisant", 2: "à améliorer", 3: "conforme aux attentes", 4: "dépasse les attentes" };

const mots = (s: string) => new Set(cle(s).split(/[^a-z0-9]+/).filter((m) => m.length > 2 && !["avec", "pour", "dans", "des", "les", "une", "sur", "chef", "agent", "aux", "par", "est", "son", "ses"].includes(m)));

/** Compétences attendues : celles de l'offre, puis les lignes de la rubrique « compétences » de la fiche de poste (sans doublon). */
export function competencesRequises(offre: string | null, fiche: string | null): string[] {
  const l = [...lireCompetences(offre)];
  for (const ligne of (fiche ?? "").split(/\n|;|\|/)) {
    const t = ligne.replace(/^[-•*\s]+/, "").replace(/\.$/, "").trim();
    if (t.length >= 3 && t.length <= 60 && !/^(mission|activit|comp[ée]tences|conditions|lieu|horaires|[àa] d[ée]finir|d[ée]finir|selon|voir)/i.test(t)) for (const x of t.split(/,| et /)) { const y = x.trim(); if (y.length >= 3 && y.length <= 40 && !/^([àa] )?d[ée]finir$|^selon\b/i.test(y)) l.push(y.charAt(0).toUpperCase() + y.slice(1)); }
  }
  const vus = new Set<string>(); return l.filter((x) => { const k = cle(x); if (vus.has(k)) return false; vus.add(k); return true; }).slice(0, 15);
}

/** Une compétence est détenue si elle correspond exactement, ou si l'une contient l'autre (« Paie » ⊂ « Gestion de la paie »). */
const detient = (mes: string[], requise: string) => { const r = cle(requise); return mes.some((m) => { const k = cle(m); return k === r || (k.length > 3 && r.includes(k)) || (r.length > 3 && k.includes(r)); }); };

export function evaluer(b: Besoin, p: ProfilInterne): Correspondance {
  const communes = b.competences.filter((c) => detient(p.competences, c)), manquantes = b.competences.filter((c) => !communes.includes(c));
  const competences = b.competences.length ? Math.round((communes.length / b.competences.length) * 50) : 0;
  const entretien = p.noteEntretien ? Math.round(((p.noteEntretien - 1) / 3) * 20) : 0;
  const potentiel = p.potentiel ? Math.round(((p.potentiel - 1) / 2) * 10) : 0;
  const motsPoste = mots(`${b.intitule} ${b.service}`), motsSouhaits = mots(p.souhaits);
  const souhaits = [...motsPoste].some((m) => motsSouhaits.has(m)) ? 10 : /mobilit|évolu|evolu|nouveau poste|responsabilit/i.test(p.souhaits) ? 5 : 0;
  const communsIntitule = [...mots(b.intitule)].filter((m) => mots(p.poste).has(m)).length;
  const proximite = Math.min(10, (p.service === b.service ? 5 : 0) + communsIntitule * 5);
  const score = competences + entretien + potentiel + souhaits + proximite;
  const raisons: string[] = [];
  raisons.push(b.competences.length ? `Compétences : ${communes.length}/${b.competences.length}${communes.length ? ` (${communes.slice(0, 4).join(", ")}${communes.length > 4 ? "…" : ""})` : ""}` : "Aucune compétence requise renseignée");
  if (p.noteEntretien) raisons.push(`Entretien ${p.anneeEntretien ?? ""} : ${p.noteEntretien}/4, ${LIBELLE_NOTE[p.noteEntretien]}`.replace("  ", " "));
  else raisons.push("Pas d'entretien évalué");
  if (p.potentiel) raisons.push(`Potentiel ${p.potentiel === 3 ? "élevé" : p.potentiel === 2 ? "moyen" : "à confirmer"}`);
  if (souhaits === 10) raisons.push("Souhait d'évolution en lien avec le poste");
  else if (souhaits === 5) raisons.push("Souhaite évoluer");
  if (p.service === b.service) raisons.push("Même service");
  return { profil: p, score, communes, manquantes, detail: { competences, entretien, potentiel, souhaits, proximite }, raisons, entretienPositif: (p.noteEntretien ?? 0) >= 3 };
}

export type Criteres = { service?: string; scoreMin?: number; entretienPositif?: boolean; contrat?: string; q?: string };
export function rechercher(b: Besoin, profils: ProfilInterne[], c: Criteres = {}): Correspondance[] {
  const q = cle(c.q ?? "");
  return profils.map((p) => evaluer(b, p))
    .filter((x) => (!c.service || x.profil.service === c.service) && (!c.contrat || x.profil.typeContrat === c.contrat) && (!c.entretienPositif || x.entretienPositif)
      && x.score >= (c.scoreMin ?? 0) && (!q || cle(`${x.profil.prenom} ${x.profil.nom} ${x.profil.poste} ${x.profil.competences.join(" ")}`).includes(q)))
    .sort((a, b2) => b2.score - a.score || b2.communes.length - a.communes.length || a.profil.nom.localeCompare(b2.profil.nom, "fr"));
}

/** Formations du catalogue qui comblent des compétences manquantes (mots communs avec l'intitulé, les objectifs ou le domaine). */
export type FormationCatalogue = { id: number; intitule: string; objectifs: string | null; domaine: string; dureeHeures: number; coutUnitaire: number; organisme: string };
export type PropositionFormation = { competence: string; formations: FormationCatalogue[]; pour: { id: number; nom: string; score: number }[] };
export function proposerFormations(top: Correspondance[], catalogue: FormationCatalogue[], max = 3): PropositionFormation[] {
  const manquantes = new Map<string, Correspondance[]>();
  for (const c of top.slice(0, max)) for (const m of c.manquantes) manquantes.set(m, [...(manquantes.get(m) ?? []), c]);
  return [...manquantes.entries()].map(([competence, cs]) => {
    const mc = mots(competence);
    const formations = catalogue.map((f) => ({ f, n: [...mots(`${f.intitule} ${f.objectifs ?? ""} ${f.domaine}`)].filter((m) => mc.has(m) || [...mc].some((x) => x.length > 4 && (m.startsWith(x.slice(0, 5)) || x.startsWith(m.slice(0, 5))))).length }))
      .filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.f.coutUnitaire - b.f.coutUnitaire).slice(0, 2).map((x) => x.f);
    return { competence, formations, pour: cs.map((c) => ({ id: c.profil.id, nom: `${c.profil.prenom} ${c.profil.nom}`, score: c.score })) };
  }).sort((a, b) => b.pour.length - a.pour.length || b.formations.length - a.formations.length);
}

/** Diffusion sur les sites d'emploi : charge utile au format attendu par chaque site (simulation : aucune clé d'API, aucun envoi). */
export type Site = "indeed" | "linkedin";
export const SITES: Record<Site, string> = { indeed: "Indeed", linkedin: "LinkedIn" };
const CONTRAT: Record<string, { indeed: string; linkedin: string }> = {
  CDI: { indeed: "fulltime", linkedin: "FULL_TIME" }, CDD: { indeed: "contract", linkedin: "CONTRACT" }, Stage: { indeed: "internship", linkedin: "INTERNSHIP" },
  Alternance: { indeed: "apprenticeship", linkedin: "OTHER" }, Freelance: { indeed: "contract", linkedin: "CONTRACT" },
};
export function chargeUtile(site: Site, o: { id: number; intitule: string; description: string; lieu: string; typeContrat: string; salaireAnnuel: number | null; entreprise: string; competences: string[] }) {
  const t = CONTRAT[o.typeContrat] ?? CONTRAT.CDI;
  if (site === "indeed") return {
    title: o.intitule, company: o.entreprise, location: { city: o.lieu, country: "FR" }, jobtype: t.indeed, description: o.description,
    salary: o.salaireAnnuel ? { min: Math.round(o.salaireAnnuel * 0.95), max: Math.round(o.salaireAnnuel * 1.1), currency: "EUR", period: "YEAR" } : undefined,
    referencenumber: `NEREIS-${o.id}`, skills: o.competences,
  };
  return {
    title: o.intitule, companyName: o.entreprise, location: `${o.lieu}, France`, employmentStatus: t.linkedin, workplaceType: "ON_SITE",
    description: { text: `${o.description}\n\nCompétences : ${o.competences.join(", ")}` }, externalJobPostingId: `NEREIS-${o.id}`, listedAt: Date.now(),
  };
}
