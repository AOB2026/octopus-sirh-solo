import { and, desc, eq, inArray, ne } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { campagnes, collaborateurs, emplois, entretiensPerf, formations, journalAudit, offres, postes, potentiels } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { lireCompetences } from "./competences";
import { ficheEnTexte, type FicheEmploi } from "./entree";
import { getEntreprise } from "./parametres";
import { chargeUtile, competencesRequises, proposerFormations, rechercher, SEUIL_RESSOURCE, SITES, type Besoin, type Criteres, type ProfilInterne, type Site } from "./ia-talents";

const rh = (a: Acteur) => a.role === "RH_ADMIN";

/** Besoin d'une offre : intitulé, service, compétences de l'offre et de la fiche de poste de sa position (ou de l'emploi). */
export async function besoinOffre(db: Db, idOffre: number) {
  const [o] = await db.select().from(offres).where(eq(offres.id, idOffre));
  if (!o) return null;
  const [p] = o.idPoste ? await db.select().from(postes).where(eq(postes.id, o.idPoste)) : [];
  const [e] = p?.idEmploi ? await db.select().from(emplois).where(eq(emplois.id, p.idEmploi)) : [];
  const fiche = p?.fichePoste ?? (e?.fiche ? ficheEnTexte(e.fiche as FicheEmploi) : null);
  // Seule la rubrique « Compétences » de la fiche est exploitée (les missions et activités ne sont pas des compétences)
  const sectionCompetences = (e?.fiche as FicheEmploi | null)?.competences ?? (fiche?.match(/comp[ée]tences[^\n:]*:\s*\n?([\s\S]*?)(?:\n\s*\n|\n[A-ZÉ][^\n]{2,40} :|$)/i)?.[1] ?? null);
  const besoin: Besoin = { intitule: o.intitule, service: o.codeService, competences: competencesRequises(o.competences, sectionCompetences) };
  return { offre: o, position: p ?? null, emploi: e ?? null, fiche, besoin };
}

/** Profils internes : salariés en poste (hors freelances), compétences, dernière note d'entretien, potentiel et souhaits d'évolution. */
export async function profilsInternes(db: Db): Promise<ProfilInterne[]> {
  const cs = await db.select().from(collaborateurs).where(and(ne(collaborateurs.statut, "sorti"), ne(collaborateurs.typeContrat, "Freelance")));
  const ids = cs.map((c) => c.idCollaborateur);
  const ents = ids.length ? await db.select({ e: entretiensPerf, annee: campagnes.annee }).from(entretiensPerf).innerJoin(campagnes, eq(campagnes.id, entretiensPerf.idCampagne))
    .where(inArray(entretiensPerf.idCollaborateur, ids)).orderBy(desc(campagnes.annee), desc(entretiensPerf.id)) : [];
  const dernier = new Map<number, (typeof ents)[number]>();
  for (const x of ents) if (x.e.noteGlobale !== null && !dernier.has(x.e.idCollaborateur)) dernier.set(x.e.idCollaborateur, x);
  const souhaits = new Map<number, string>();
  for (const x of ents) if (x.e.souhaitsEvolution && !souhaits.has(x.e.idCollaborateur)) souhaits.set(x.e.idCollaborateur, x.e.souhaitsEvolution);
  const pot = new Map((await db.select().from(potentiels)).map((p) => [p.idCollaborateur, p.niveau]));
  return cs.map((c) => ({
    id: c.idCollaborateur, nom: c.nom, prenom: c.prenom, service: c.codeService, poste: c.intitulePoste, classification: c.niveauClassification, typeContrat: c.typeContrat,
    competences: lireCompetences(c.competencesCles), noteEntretien: dernier.get(c.idCollaborateur)?.e.noteGlobale ?? null, anneeEntretien: dernier.get(c.idCollaborateur)?.annee ?? null,
    potentiel: pot.get(c.idCollaborateur) ?? null, souhaits: souhaits.get(c.idCollaborateur) ?? "",
  }));
}

export async function talentsPourOffre(db: Db, a: Acteur, idOffre: number, c: Criteres = {}, o: { journaliser?: boolean } = {}) {
  if (!rh(a)) return null;
  const b = await besoinOffre(db, idOffre);
  if (!b) return null;

  const profils = await profilsInternes(db);
  const resultats = rechercher(b.besoin, profils, c), tous = rechercher(b.besoin, profils, {});
  const ressource = tous.some((x) => x.score >= SEUIL_RESSOURCE);
  const catalogue = (await db.select().from(formations).where(ne(formations.statut, "Annulée"))).map((f) => ({ id: f.id, intitule: f.intitule, objectifs: f.objectifs, domaine: f.domaine, dureeHeures: Number(f.dureeHeures), coutUnitaire: Number(f.coutUnitaire), organisme: f.organisme }));
  const propositions = ressource ? [] : proposerFormations(tous, catalogue, 3);
  if (o.journaliser !== false) await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "ia_talents_recherche", objet: String(idOffre), detail: { criteres: c, resultats: resultats.length, meilleur: tous[0]?.score ?? 0, ressource } });
  return { ...b, resultats, ressource, meilleurScore: tous[0]?.score ?? 0, propositions, diffusions: await diffusionsOffre(db, idOffre) };
}

export async function diffusionsOffre(db: Db, idOffre: number) {
  const l = await db.select().from(journalAudit).where(and(eq(journalAudit.action, "offre_diffusee"), eq(journalAudit.objet, String(idOffre)))).orderBy(desc(journalAudit.id));
  return l.map((x) => ({ site: (x.detail as { site: Site }).site, reference: (x.detail as { reference: string }).reference, le: x.creeLe }));
}

/** Diffusion simulée sur Indeed ou LinkedIn : construit la charge utile de l'API du site, la trace, ne l'envoie pas (pas de clé d'API). */
export async function diffuserOffre(db: Db, a: Acteur, idOffre: number, site: string): Promise<Resultat<{ reference: string; charge: unknown }>> {
  if (!rh(a)) return { ok: false, erreur: "Réservé à la RH." };
  if (!Object.hasOwn(SITES, site)) return { ok: false, erreur: "Site d'emploi inconnu." };
  const b = await besoinOffre(db, idOffre);
  if (!b) return { ok: false, erreur: "Offre introuvable." };
  if (b.offre.statut === "Annulée" || b.offre.statut === "Pourvue") return { ok: false, erreur: "Offre clôturée : diffusion impossible." };
  if (b.offre.statut !== "Publiée") return { ok: false, erreur: "Publiez d'abord l'offre dans le SIRH, puis diffusez-la sur les sites d'emploi." };
  const e = await getEntreprise(db);
  const charge = chargeUtile(site as Site, {
    id: b.offre.id, intitule: b.offre.intitule, description: [b.offre.description, b.fiche].filter(Boolean).join("\n\n") || b.offre.intitule, lieu: b.position?.etablissement ?? "Paris",
    typeContrat: b.offre.typeContrat, salaireAnnuel: b.position?.salaireReference ? Number(b.position.salaireReference) * 12 : null, entreprise: e.nom.replace(/\s*\(société fictive\)/, ""), competences: b.besoin.competences,
  });
  const reference = `${site.toUpperCase()}-SIMU-${idOffre}-${Date.now().toString(36).toUpperCase()}`;
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "offre_diffusee", objet: String(idOffre), detail: { site, reference, simulation: true, charge } });
  return { ok: true, reference, charge };
}
