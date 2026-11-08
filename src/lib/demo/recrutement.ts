import { count, eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { candidats, candidatHistorique, candidatNotes, collaborateurs, entretiensRecrutement, offres, onboardingTaches, utilisateurs } from "@/db/schema";
import { ajouterJours } from "../gta";
import { CHECKLIST_ACCUEIL, echeanceTache, type Etape } from "../recrutement";

type O = { intitule: string; service: string; contrat: string; postes: number; statut: string; pubJ: number | null; desc: string; comp: string };
const OFFRES: O[] = [
  { intitule: "Gestionnaire de paie", service: "RH", contrat: "CDI", postes: 1, statut: "Publiée", pubJ: -38, desc: "Réaliser la paie mensuelle d'un portefeuille de salariés, sécuriser les déclarations sociales (DSN) et conseiller les managers.", comp: "Paie | DSN | Excel | Droit social" },
  { intitule: "Chef de rayon", service: "VENTES", contrat: "CDI", postes: 2, statut: "Publiée", pubJ: -30, desc: "Encadrer une équipe de vendeurs, piloter les ventes et la rotation des stocks du rayon.", comp: "Management | Merchandising | Gestion des stocks | Relation client" },
  { intitule: "Cariste", service: "LOG", contrat: "CDD", postes: 3, statut: "Publiée", pubJ: -20, desc: "Conduire un chariot élévateur, préparer les commandes et assurer le chargement des camions.", comp: "CACES R489 | Préparation de commandes | Sécurité" },
  { intitule: "Développeur applicatif", service: "IT", contrat: "CDI", postes: 1, statut: "Pourvue", pubJ: -95, desc: "Développer et maintenir les applications internes, dont le SIRH.", comp: "TypeScript | SQL | API REST | Tests" },
  { intitule: "Assistant achats", service: "ACHAT", contrat: "Alternance", postes: 1, statut: "Brouillon", pubJ: null, desc: "Assister l'équipe achats dans le suivi des commandes et des fournisseurs.", comp: "Excel | Négociation | Anglais" },
  { intitule: "Responsable marketing digital", service: "MKT", contrat: "CDI", postes: 1, statut: "Annulée", pubJ: -70, desc: "Définir et piloter la stratégie digitale de l'enseigne.", comp: "SEO | Réseaux sociaux | Analytics" },
];
const SOURCES = ["Site carrière", "LinkedIn", "Indeed", "Cooptation", "Candidature spontanée", "Cabinet"];
const PRENOMS = ["Lina", "Hugo", "Sofia", "Nathan", "Camille", "Ilyes", "Chloé", "Mathis", "Jade", "Yanis", "Manon", "Louis", "Inès", "Paul", "Clara", "Adam", "Zoé", "Théo"];
const NOMS = ["Moreau", "Lambert", "Rousseau", "Fournier", "Girard", "Bonnet", "Dupuis", "Lefèbvre", "Mercier", "Blanc", "Guérin", "Perrin", "Colin", "Vidal", "Caron", "Renaud", "Marchand", "Noël"];

/** Offres, candidats (à toutes les étapes), entretiens à venir et checklists d'accueil de démonstration. N'agit que si aucune offre n'existe. */
export async function chargerDemoRecrutement(db: Db, ref: string): Promise<{ charge: boolean }> {
  const [{ n }] = await db.select({ n: count() }).from(offres);
  if (Number(n) > 0) return { charge: false };
  const gens = await db.select({ id: collaborateurs.idCollaborateur, service: collaborateurs.codeService, role: collaborateurs.profilAcces }).from(collaborateurs).where(eq(collaborateurs.statut, "en_poste"));
  const managers = gens.filter((g) => g.role === "MANAGER");
  if (managers.length === 0) return { charge: false };
  const rh = (await db.select({ id: utilisateurs.id }).from(utilisateurs).where(eq(utilisateurs.role, "RH_ADMIN")))[0]?.id ?? null;
  const managerDe = (service: string) => (managers.find((m) => m.service === service) ?? managers[0]).id;

  const ids: number[] = [];
  for (const o of OFFRES) {
    const [r] = await db.insert(offres).values({ intitule: o.intitule, codeService: o.service, idManager: managerDe(o.service), typeContrat: o.contrat, nbPostes: o.postes, description: o.desc, competences: o.comp, statut: o.statut, idCreateur: rh, publieeLe: o.pubJ === null ? null : ajouterJours(ref, o.pubJ), clotureeLe: o.statut === "Pourvue" ? ajouterJours(ref, -20) : o.statut === "Annulée" ? ajouterJours(ref, -40) : null }).returning({ id: offres.id });
    ids.push(r.id);
  }
  // [offre, étape, jours depuis la création, compétences du candidat, motif de refus]
  const plan: [number, Etape, number, string, string?][] = [
    [0, "nouveau", 2, "Paie | Excel"], [0, "nouveau", 4, "Droit social | Excel | DSN"], [0, "preselectionne", 12, "Paie | DSN | Excel | Droit social"], [0, "entretien_planifie", 20, "Paie | DSN | Droit social"], [0, "refuse", 25, "Comptabilité", "Profil insuffisant sur la DSN"],
    [1, "nouveau", 3, "Management | Relation client"], [1, "preselectionne", 9, "Management | Merchandising | Relation client"], [1, "entretien_planifie", 14, "Management | Gestion des stocks | Merchandising"], [1, "offre_envoyee", 22, "Management | Merchandising | Gestion des stocks | Relation client"], [1, "refuse", 18, "Relation client", "Prétentions salariales trop élevées"],
    [2, "nouveau", 1, "CACES R489"], [2, "preselectionne", 6, "CACES R489 | Sécurité"], [2, "entretien_planifie", 9, "CACES R489 | Préparation de commandes | Sécurité"], [2, "integre", 17, "CACES R489 | Préparation de commandes | Sécurité"],
    [3, "integre", 80, "TypeScript | SQL | API REST | Tests"], [3, "refuse", 70, "SQL", "Expérience trop junior"],
    [5, "refuse", 60, "SEO", "Offre annulée : recrutement suspendu"],
  ];
  const today = ref;
  let i = 0;
  for (const [io, etape, age, comp, motif] of plan) {
    const o = OFFRES[io];
    const idOffre = ids[io];
    const cree = ajouterJours(ref, -age);
    const prenom = PRENOMS[i % PRENOMS.length], nom = NOMS[(i * 5 + 3) % NOMS.length];
    const integration = etape === "integre" ? (io === 3 ? ajouterJours(ref, -25) : ajouterJours(ref, 21)) : null;
    const [c] = await db.insert(candidats).values({ idOffre, prenom, nom, email: `${prenom}.${nom}${i}@exemple.fr`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""), telephone: `06 12 34 ${String(10 + i).padStart(2, "0")} ${String(20 + i).padStart(2, "0")}`, source: SOURCES[i % SOURCES.length], competences: comp, etape, motifRefus: motif ?? null, dateIntegration: integration, creeLe: new Date(`${cree}T09:00:00Z`) }).returning({ id: candidats.id });
    const parcours: Etape[] = ["nouveau", "preselectionne", "entretien_planifie", "offre_envoyee", "integre"];
    const jusque = etape === "refuse" ? Math.min(2, i % 3) : parcours.indexOf(etape);
    let prec: string | null = null;
    for (let k = 0; k <= jusque; k++) { await db.insert(candidatHistorique).values({ idCandidat: c.id, etapeDe: prec, etapeVers: parcours[k], idUtilisateur: rh, creeLe: new Date(`${ajouterJours(cree, k * 3)}T10:00:00Z`) }); prec = parcours[k]; }
    if (etape === "refuse") await db.insert(candidatHistorique).values({ idCandidat: c.id, etapeDe: prec, etapeVers: "refuse", motif, idUtilisateur: rh, creeLe: new Date(`${ajouterJours(cree, 8)}T10:00:00Z`) });
    if (jusque >= 1) await db.insert(candidatNotes).values({ idCandidat: c.id, idAuteur: rh, texte: "Profil cohérent avec le poste, motivation claire. À confronter à l'équipe lors de l'entretien.", creeLe: new Date(`${ajouterJours(cree, 3)}T11:00:00Z`) });
    if (etape === "entretien_planifie") {
      await db.insert(entretiensRecrutement).values({ idCandidat: c.id, idInterviewer: managerDe(o.service), dateEntretien: ajouterJours(today, 1 + (i % 5)), heure: ["09:30", "11:00", "14:00", "16:30"][i % 4], lieu: i % 2 ? "Salle de réunion 2" : "Visioconférence", statut: "planifie", idPlanificateur: rh });
    }
    if (etape === "offre_envoyee" || etape === "integre") {
      await db.insert(entretiensRecrutement).values({ idCandidat: c.id, idInterviewer: managerDe(o.service), dateEntretien: ajouterJours(cree, 10), heure: "10:00", lieu: "Siège", statut: "realise", idPlanificateur: rh });
    }
    if (etape === "integre" && integration) {
      await db.insert(onboardingTaches).values(CHECKLIST_ACCUEIL.map((t, k) => { const ech = echeanceTache(integration, t.delaiJours); const fait = io === 3 ? ech <= ref : k < 3; return { idCandidat: c.id, libelle: t.libelle, responsable: t.responsable, echeance: ech, fait, faitLe: fait ? (ech < ref ? ech : ref) : null }; }));
    }
    i++;
  }
  return { charge: true };
}
