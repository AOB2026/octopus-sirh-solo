import { and, desc, eq, gte, lte, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { actualites, formationSessions, formations, offres, journalAudit } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { ajouterJours, frDate } from "./gta";
import { lirePreferences, ABONNEMENTS, type Abonnement } from "./preferences";
import { OFFRES_CE, CATEGORIES_CE } from "./ce";

/** Volet droit du portail (lot 45) : vignettes défilantes CE, micro-planning sur deux jours, actualités selon les abonnements. */
export type Vignette = { titre: string; detail: string; href: string; etiquette: string };
export type Volet = { ce: Vignette[]; planning: { date: string; libelle: string; lignes: string[] }[]; actualites: Vignette[]; ouvert: boolean; abonnements: Abonnement[] };

export async function construireVolet(db: Db, a: Acteur, ref: string): Promise<Volet> {
  const prefs = await lirePreferences(db, a.idUtilisateur);
  // CE : une offre par catégorie en tête de défilement, puis les autres
  const ce = [...OFFRES_CE].sort((x, y) => x.categorie.localeCompare(y.categorie)).map((o) => ({ titre: o.titre, detail: `${o.prixCe.toLocaleString("fr-FR")} € au lieu de ${o.prixPublic.toLocaleString("fr-FR")} € · ${o.partenaire}`, href: `/ce#${o.id}`, etiquette: CATEGORIES_CE[o.categorie] }));
  // Micro-planning : aujourd'hui et demain
  const planning: Volet["planning"] = [];
  if (a.idCollaborateur !== null) {
    const { calculerTemps } = await import("./gta-temps-db");
    const demain = ajouterJours(ref, 1);
    const d = (await calculerTemps(db, [a.idCollaborateur], ref, demain, ref)).get(a.idCollaborateur);
    const sess = await db.select({ t: formations.intitule, d: formationSessions.dateDebut, f: formationSessions.dateFin }).from(formationSessions).innerJoin(formations, eq(formations.id, formationSessions.idFormation))
      .where(and(lte(formationSessions.dateDebut, demain), gte(formationSessions.dateFin, ref), sql`exists (select 1 from formation_inscriptions i where i.id_session = ${formationSessions.id} and i.id_collaborateur = ${a.idCollaborateur} and i.statut in ('confirmee','validee_manager','validee'))`));
    for (const [date, libelle] of [[ref, "Aujourd'hui"], [demain, "Demain"]] as const) {
      const j = d?.jours.find((x) => x.date === date);
      const lignes: string[] = [];
      if (j?.absence) lignes.push(`Absence : ${j.absence.type}`);
      else if (j?.plage) lignes.push(`${j.plage.debut} – ${j.plage.fin}${j.plage.pause ? ` (pause ${j.plage.pause} min)` : ""}${j.plage.activite ? ` · ${j.plage.activite}` : ""}`);
      else lignes.push(j?.ferie ? "Jour férié" : "Repos");
      for (const s of sess) if (s.d <= date && s.f >= date) lignes.push(`Formation : ${s.t}`);
      planning.push({ date, libelle: `${libelle} · ${frDate(date).slice(0, 5)}`, lignes });
    }
  }
  // Actualités selon les abonnements
  const ab = new Set(prefs.abonnements);
  const act: (Vignette & { tri: string })[] = [];
  const themesActus = (["actualites", "seminaires", "securite"] as const).filter((x) => ab.has(x));
  if (themesActus.length) for (const x of await db.select().from(actualites).where(and(inArray(actualites.theme, themesActus), lte(actualites.publieLe, ref))).orderBy(desc(actualites.publieLe)).limit(12))
    act.push({ titre: x.titre, detail: x.dateEvenement ? `${x.resume} · le ${frDate(x.dateEvenement)}` : x.resume, href: `/actualites/${x.id}`, etiquette: ABONNEMENTS[x.theme as Abonnement] ?? "Actualité", tri: x.dateEvenement ?? x.publieLe });
  if (ab.has("formations")) for (const s of await db.select({ id: formations.id, t: formations.intitule, d: formationSessions.dateDebut, l: formationSessions.lieu }).from(formationSessions).innerJoin(formations, eq(formations.id, formationSessions.idFormation)).where(and(gte(formationSessions.dateDebut, ref), lte(formationSessions.dateDebut, ajouterJours(ref, 90)))).orderBy(formationSessions.dateDebut).limit(5))
    act.push({ titre: s.t, detail: `Session le ${frDate(s.d)}${s.l ? ` · ${s.l}` : ""}`, href: `/formation`, etiquette: ABONNEMENTS.formations, tri: s.d });
  if (ab.has("postes")) for (const o of await db.select().from(offres).where(eq(offres.statut, "Publiée")).orderBy(desc(offres.publieeLe)).limit(5))
    act.push({ titre: `Poste ouvert : ${o.intitule}`, detail: `${o.typeContrat} · service ${o.codeService}`, href: `/recrutement/offres/${o.id}`, etiquette: ABONNEMENTS.postes, tri: o.publieeLe ?? ref });
  return { ce, planning, actualites: act.sort((x, y) => x.tri.localeCompare(y.tri)).map(({ tri: _t, ...v }) => v), ouvert: prefs.voletDroit, abonnements: prefs.abonnements };
}

/** Actualités FICTIVES de démonstration, insérées une seule fois. */
export async function assurerActualitesDemo(db: Db, ref: string): Promise<number> {
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(actualites);
  if (Number(n) > 0) return 0;
  const j = (k: number) => ajouterJours(ref, k);
  await db.insert(actualites).values([
    { theme: "actualites", titre: "Ouverture du nouveau magasin de Montreuil", resume: "L'équipe s'agrandit : 25 postes ouverts en magasin.", contenu: "Le magasin de Montreuil ouvrira ses portes au printemps. Les postes sont proposés en priorité en mobilité interne : consultez les offres dans le module Recrutement.", publieLe: j(-3) },
    { theme: "actualites", titre: "Résultats de l'enquête de qualité de vie au travail", resume: "84 % de participation, merci à tous.", contenu: "Les résultats détaillés seront présentés par service. Un plan d'action sera construit avec les représentants du personnel.", publieLe: j(-10) },
    { theme: "seminaires", titre: "Séminaire des managers", resume: "Deux jours sur le management de proximité.", contenu: "Le séminaire annuel des managers aura lieu au siège. Programme : animation d'équipe, prévention des risques psychosociaux, organisation du travail.", dateEvenement: j(21), publieLe: j(-5) },
    { theme: "seminaires", titre: "Petit-déjeuner d'accueil des nouveaux arrivants", resume: "Rencontre avec la direction et les RH.", contenu: "Tous les salariés arrivés depuis moins de trois mois sont conviés.", dateEvenement: j(9), publieLe: j(-2) },
    { theme: "securite", titre: "Référents incendie : nouvelle liste par étage", resume: "Deux référents désignés par étage et par magasin.", contenu: "La liste des référents incendie et des sauveteurs secouristes du travail est affichée à chaque accueil et disponible auprès des RH. Exercice d'évacuation prévu ce trimestre.", publieLe: j(-7) },
    { theme: "securite", titre: "Exercice d'évacuation incendie", resume: "Exercice obligatoire au siège et dans les magasins.", contenu: "L'exercice se déroulera en matinée. Suivez les consignes des référents incendie et rejoignez le point de rassemblement.", dateEvenement: j(14), publieLe: j(-1) },
  ]);
  return 6;
}

export async function publierActualite(db: Db, a: Acteur, o: { theme: string; titre: string; resume: string; contenu: string; dateEvenement: string | null }, ref: string): Promise<Resultat<{ id: number }>> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Seule la RH publie des actualités." };
  if (!["actualites", "seminaires", "securite"].includes(o.theme)) return { ok: false, erreur: "Thème inconnu (les formations et les postes sont publiés depuis leurs modules)." };
  if (o.titre.trim().length < 5 || o.resume.trim().length < 5) return { ok: false, erreur: "Titre et résumé obligatoires (5 caractères au moins)." };
  if (o.dateEvenement && !/^\d{4}-\d{2}-\d{2}$/.test(o.dateEvenement)) return { ok: false, erreur: "Date invalide." };
  const [r] = await db.insert(actualites).values({ theme: o.theme, titre: o.titre.trim().slice(0, 120), resume: o.resume.trim().slice(0, 200), contenu: o.contenu.trim().slice(0, 5000), dateEvenement: o.dateEvenement || null, publieLe: ref, idAuteur: a.idUtilisateur }).returning({ id: actualites.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "actualite_publiee", objet: String(r.id), detail: { titre: o.titre } });
  return { ok: true, id: r.id };
}
