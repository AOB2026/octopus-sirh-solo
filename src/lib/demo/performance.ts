import { count, eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { campagnes, collaborateurs, entretiensPerf, objectifs, potentiels, utilisateurs } from "@/db/schema";
import { ajouterJours } from "../gta";
import { SECTIONS } from "../performance";
import { populationCampagne } from "../performance-db";
import { prng } from "./prng";

const TEXTES: Record<string, string[]> = {
  bilanPeriode: ["Objectifs de l'année globalement atteints, avec une bonne autonomie sur les dossiers courants.", "Année marquée par un fort investissement sur les projets transverses ; quelques retards sur le suivi administratif.", "Résultats en progression sur le second semestre après une prise de poste exigeante."],
  evaluationCompetences: ["Maîtrise solide des outils métier ; à consolider : communication écrite et gestion des priorités.", "Très bonne expertise technique, à partager davantage avec l'équipe.", "Compétences en cours d'acquisition, bonne capacité d'apprentissage."],
  souhaitsEvolution: ["Souhaite évoluer vers des responsabilités d'encadrement à moyen terme.", "Intéressé(e) par une mobilité vers un autre service dans les deux ans.", "Souhaite approfondir son expertise actuelle avant toute évolution."],
  besoinsFormation: ["Management de proximité et conduite de réunion.", "Perfectionnement Excel et analyse de données.", "Habilitations réglementaires à renouveler ; anglais professionnel."],
  syntheseManager: ["Collaborateur fiable et apprécié de l'équipe. Priorités de l'année à venir : autonomie sur les projets et partage de connaissances.", "Bonne dynamique. Un point d'attention sur la planification, à suivre au prochain point d'étape.", "Contribution très positive. Un plan de progression est proposé pour développer le potentiel."],
};
const OBJECTIFS = ["Réduire de 20 % les délais de traitement des dossiers", "Obtenir la certification métier du poste", "Former un nouveau collègue sur les outils internes", "Améliorer le taux de satisfaction interne à 90 %", "Documenter les procédures du service", "Piloter un projet d'amélioration continue", "Atteindre les objectifs de vente trimestriels", "Mettre en place un tableau de bord de suivi"];

/** Deux campagnes (2025 clôturée, 2026 ouverte), entretiens à tous les statuts, objectifs et niveaux de potentiel. N'agit que s'il n'existe aucune campagne. */
export async function chargerDemoPerformance(db: Db, ref: string): Promise<{ charge: boolean }> {
  const [{ n }] = await db.select({ n: count() }).from(campagnes);
  if (Number(n) > 0) return { charge: false };
  const alea = prng(10); const pick = <T,>(l: T[]) => l[Math.floor(alea() * l.length)];
  const rh = (await db.select({ id: utilisateurs.id }).from(utilisateurs).where(eq(utilisateurs.role, "RH_ADMIN")))[0]?.id ?? null;
  const annee = Number(ref.slice(0, 4));
  const defs = [
    { intitule: `Entretiens annuels ${annee - 1}`, annee: annee - 1, debut: `${annee}-01-12`, fin: `${annee}-03-31`, statut: "Clôturée" },
    { intitule: `Entretiens annuels ${annee}`, annee, debut: ajouterJours(ref, -30), fin: ajouterJours(ref, 45), statut: "Ouverte" },
  ];
  for (const d of defs) {
    const [camp] = await db.insert(campagnes).values({ intitule: d.intitule, typeEntretien: "annuel", annee: d.annee, dateDebut: d.debut, dateFin: d.fin, statut: d.statut, idCreateur: rh }).returning();
    const { concernes } = await populationCampagne(db, { services: null });
    for (const p of concernes) {
      const tirage = alea();
      const statut = d.statut === "Clôturée" ? (tirage < 0.92 ? "signe" : "soumis") : tirage < 0.4 ? "signe" : tirage < 0.55 ? "soumis" : tirage < 0.75 ? "en_cours" : "brouillon";
      const rempli = statut !== "brouillon";
      const note = rempli ? (alea() < 0.15 ? 2 : alea() < 0.6 ? 3 : 4) : null;
      const complet = statut === "soumis" || statut === "signe";
      const dateEnt = complet ? (d.statut === "Clôturée" ? ajouterJours(d.debut, Math.floor(alea() * 60)) : ajouterJours(ref, -Math.floor(alea() * 25))) : null;
      const sections = Object.fromEntries(SECTIONS.map((s) => [s.cle, rempli ? pick(TEXTES[s.cle]) : null]));
      const soumisLe = complet && dateEnt ? new Date(`${dateEnt}T16:00:00Z`) : null;
      const [e] = await db.insert(entretiensPerf).values({ idCampagne: camp.id, idCollaborateur: p.id, idManager: p.idManager!, statut, dateEntretien: dateEnt, ...sections, noteGlobale: complet ? note : null, soumisLe, signeLe: statut === "signe" && dateEnt ? new Date(`${ajouterJours(dateEnt, 2)}T10:00:00Z`) : null, commentaireCollaborateur: statut === "signe" && alea() < 0.3 ? "Merci pour cet échange constructif, je suis d'accord avec les objectifs proposés." : null }).returning({ id: entretiensPerf.id });
      if (d.statut === "Ouverte" && complet && alea() < 0.7) {
        const ech = ajouterJours(ref, Math.floor(alea() * 200) - 20);
        const avancement = ech < ref ? Math.floor(alea() * 70) : Math.floor(alea() * 100);
        await db.insert(objectifs).values({ idCollaborateur: p.id, idEntretien: e.id, intitule: pick(OBJECTIFS), description: "Indicateur : atteinte mesurée lors du prochain point d'étape.", echeance: ech, avancement: avancement >= 100 ? 95 : avancement, statut: "en_cours", idCreateur: rh });
      }
    }
  }
  // Quelques objectifs déjà atteints et des niveaux de potentiel (environ 70 % des collaborateurs).
  const gens = await db.select({ id: collaborateurs.idCollaborateur }).from(collaborateurs).where(eq(collaborateurs.statut, "en_poste"));
  for (const g of gens) {
    if (alea() < 0.7) await db.insert(potentiels).values({ idCollaborateur: g.id, niveau: alea() < 0.2 ? 3 : alea() < 0.7 ? 2 : 1, idUtilisateur: rh });
    if (alea() < 0.12) await db.insert(objectifs).values({ idCollaborateur: g.id, intitule: pick(OBJECTIFS), echeance: ajouterJours(ref, -15), avancement: 100, statut: "atteint", idCreateur: rh });
  }
  return { charge: true };
}
