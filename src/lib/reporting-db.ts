import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import type { Db } from "@/db/connect";
import {
  collaborateurs, demandesAbsence, entretiensPerf, formationInscriptions, formations, formationSessions, habilitationObtentions,
  infosPersonnelles, journalAudit, mobiliteChoix, potentiels, rapports, utilisateurs, visitesMedicales,
} from "@/db/schema";
import type { Acteur } from "./gta-db";
import { organisationDe, societeActuelle } from "./organisation";
import { MODES } from "./mobilite";
import { notifier } from "./notifications-db";
import { genererXlsx, type ColonneExport } from "./xlsx";
import { COLONNE, anneesEntre, besoinPeriode, dansPopulation, joursDansPeriode, partageService, type Definition, type Parametres } from "./reporting";

/**
 * Reporting (lot 59). Accès : RH (toute l'entreprise) et managers (leur équipe directe et eux-mêmes).
 * Un rapport partagé est toujours calculé avec les droits de la personne qui le génère : un manager ne voit jamais les colonnes réservées aux RH.
 */
export const peutReporter = (a: Acteur) => a.role === "RH_ADMIN" || a.role === "MANAGER";
type Valeur = string | number | null;
export type Ligne = Record<string, Valeur>;
const num = (x: unknown) => (x === null || x === undefined || x === "" ? null : Number(x));

export async function executer(db: Db, a: Acteur, d: Definition, p: Parametres): Promise<{ colonnes: { cle: string; libelle: string; format: string; masquee: boolean }[]; lignes: Ligne[]; total: number }> {
  if (!peutReporter(a)) return { colonnes: [], lignes: [], total: 0 };
  const rh = a.role === "RH_ADMIN";
  const colonnes = d.colonnes.map((c) => COLONNE.get(c)!).filter(Boolean).map((c) => ({ cle: c.cle, libelle: c.libelle, format: c.format, masquee: !!c.rh && !rh }));
  let base = await db.select().from(collaborateurs);
  if (!rh) base = base.filter((c) => c.idCollaborateur === a.idCollaborateur || c.idManager === a.idCollaborateur);
  const tousNoms = new Map((await db.select({ id: collaborateurs.idCollaborateur, p: collaborateurs.prenom, n: collaborateurs.nom }).from(collaborateurs)).map((c) => [c.id, `${c.p} ${c.n}`]));
  const f = d.filtres;
  const recherche = (f.recherche ?? "").toLowerCase();
  const personnes = f.personnes ? new Set(f.personnes.split(",").map(Number)) : null;
  const pop = base.filter((c) => {
    const o = organisationDe(c);
    return dansPopulation({ id: c.idCollaborateur, embauche: c.dateEmbauche, sortie: c.dateSortie }, d.population, p)
      && (!f.service || c.codeService === f.service) && (!f.societe || o.societe === societeActuelle(f.societe)) && (!f.etablissement || o.etablissement === f.etablissement)
      && (!f.csp || o.csp === f.csp) && (!f.manager || String(c.idManager) === f.manager) && (!f.type_contrat || c.typeContrat === f.type_contrat)
      && (!recherche || `${c.prenom} ${c.nom} ${c.idCollaborateur} ${c.intitulePoste}`.toLowerCase().includes(recherche))
      && (!personnes || personnes.has(c.idCollaborateur));
  }).sort((x, y) => x.nom.localeCompare(y.nom, "fr") || x.prenom.localeCompare(y.prenom, "fr"));
  const ids = pop.map((c) => c.idCollaborateur);
  const veut = (...cles: string[]) => cles.some((k) => d.colonnes.includes(k));
  const dateRef = besoinPeriode(d) ? p.fin : p.date;

  const infos = ids.length && veut("adresse", "code_postal", "ville", "telephone", "email_perso", "situation_familiale", "enfants", "contact_urgence") && rh
    ? new Map((await db.select().from(infosPersonnelles).where(inArray(infosPersonnelles.idCollaborateur, ids))).map((i) => [i.idCollaborateur, i])) : new Map();
  const absences = ids.length && veut("jours_absence", "jours_cp", "jours_maladie", "nb_demandes")
    ? await db.select().from(demandesAbsence).where(and(inArray(demandesAbsence.idCollaborateur, ids), sql`${demandesAbsence.dateDebut} <= ${p.fin}`, sql`${demandesAbsence.dateFin} >= ${p.debut}`)) : [];
  const forma = ids.length && veut("formations_suivies", "heures_formation", "derniere_formation")
    ? await db.select({ idc: formationInscriptions.idCollaborateur, statut: formationInscriptions.statut, debut: formationSessions.dateDebut, fin: formationSessions.dateFin, intitule: formations.intitule, heures: formations.dureeHeures })
      .from(formationInscriptions).innerJoin(formationSessions, eq(formationSessions.id, formationInscriptions.idSession)).innerJoin(formations, eq(formations.id, formationSessions.idFormation))
      .where(and(inArray(formationInscriptions.idCollaborateur, ids), eq(formationInscriptions.statut, "confirmee"))) : [];
  const habil = ids.length && veut("habilitations") ? await db.select().from(habilitationObtentions).where(inArray(habilitationObtentions.idCollaborateur, ids)) : [];
  const entretiens = ids.length && veut("dernier_entretien", "note_entretien", "souhaits_evolution")
    ? await db.select().from(entretiensPerf).where(inArray(entretiensPerf.idCollaborateur, ids)).orderBy(desc(entretiensPerf.dateEntretien)) : [];
  const pots = ids.length && veut("potentiel") && rh ? new Map((await db.select().from(potentiels).where(inArray(potentiels.idCollaborateur, ids))).map((x) => [x.idCollaborateur, x.niveau])) : new Map();
  const visites = ids.length && veut("derniere_visite", "type_visite") ? await db.select().from(visitesMedicales).where(inArray(visitesMedicales.idCollaborateur, ids)).orderBy(desc(visitesMedicales.dateVisite)) : [];
  const mobilite = ids.length && veut("mode_deplacement", "prime_mobilite")
    ? await db.select().from(mobiliteChoix).where(and(inArray(mobiliteChoix.idCollaborateur, ids), eq(mobiliteChoix.statut, "valide"))).orderBy(desc(mobiliteChoix.id)) : [];

  const lignes: Ligne[] = pop.map((c) => {
    const o = organisationDe(c), i = infos.get(c.idCollaborateur);
    const abs = absences.filter((x) => x.idCollaborateur === c.idCollaborateur && x.statut === "validee");
    const jp = (t?: string) => Math.round(abs.filter((x) => !t || x.type === t).reduce((s, x) => s + joursDansPeriode({ dateDebut: x.dateDebut, dateFin: x.dateFin, jours: Number(x.jours) }, p.debut, p.fin), 0) * 10) / 10;
    const fo = forma.filter((x) => x.idc === c.idCollaborateur);
    const foP = fo.filter((x) => x.debut <= p.fin && x.fin >= p.debut);
    const derniere = fo.filter((x) => x.fin <= dateRef).sort((x, y) => y.fin.localeCompare(x.fin))[0];
    const ent = entretiens.find((x) => x.idCollaborateur === c.idCollaborateur && x.dateEntretien && x.dateEntretien <= dateRef);
    const vis = visites.find((x) => x.idCollaborateur === c.idCollaborateur && x.dateVisite <= dateRef);
    const mob = mobilite.find((x) => x.idCollaborateur === c.idCollaborateur);
    const v: Record<string, Valeur> = {
      matricule: c.idCollaborateur, nom: c.nom, prenom: c.prenom, email: c.email, date_naissance: c.dateNaissance, age: Math.floor(anneesEntre(c.dateNaissance, dateRef)),
      poste: c.intitulePoste, service: c.codeService, societe: o.societe, etablissement: o.etablissement, bu: o.bu, csp: o.csp, classification: c.niveauClassification,
      manager: c.idManager ? tousNoms.get(c.idManager) ?? String(c.idManager) : "", profil: c.profilAcces,
      type_contrat: c.typeContrat, date_embauche: c.dateEmbauche, anciennete: Math.round(anneesEntre(c.dateEmbauche, dateRef) * 10) / 10, date_fin_contrat: c.dateFinContrat,
      temps_travail: Math.round(Number(c.tauxTempsTravail) * 100), statut: c.statut === "sorti" ? "Sorti" : "En poste", date_sortie: c.dateSortie, motif_sortie: c.motifSortie,
      salaire_mensuel: num(c.salaireBrutMensuel), salaire_annuel: Math.round(Number(c.salaireBrutMensuel) * 12 * 100) / 100, prime_mobilite: mob ? num(mob.montantMensuel) : null,
      solde_cp: num(c.soldeCp), solde_rtt: num(c.soldeRtt), jours_absence: jp(), jours_cp: jp("CP"), jours_maladie: jp("Maladie"), nb_demandes: absences.filter((x) => x.idCollaborateur === c.idCollaborateur).length,
      adresse: i?.adresse ?? null, code_postal: i?.codePostal ?? null, ville: i?.ville ?? null, telephone: i?.telephone ?? null, email_perso: i?.emailPerso ?? null,
      situation_familiale: i?.situationFamiliale ?? null, enfants: i ? i.enfants : null, contact_urgence: i?.contactUrgence ?? null,
      mode_deplacement: mob ? MODES[mob.mode as keyof typeof MODES]?.libelle ?? mob.mode : null,
      niveau_formation: c.niveauFormation, competences: (c.competencesCles ?? "").split("|").filter(Boolean).join(", "),
      formations_suivies: foP.length, heures_formation: foP.reduce((s, x) => s + Number(x.heures), 0), derniere_formation: derniere ? `${derniere.intitule} (${derniere.fin.split("-").reverse().join("/")})` : null,
      habilitations: habil.filter((x) => x.idCollaborateur === c.idCollaborateur && x.dateObtention <= dateRef && x.dateExpiration >= dateRef).length,
      dernier_entretien: ent?.dateEntretien ?? null, note_entretien: ent?.noteGlobale ?? null, souhaits_evolution: ent?.souhaitsEvolution ?? null,
      potentiel: pots.get(c.idCollaborateur) ?? null, derniere_visite: vis?.dateVisite ?? null, type_visite: vis?.type ?? null,
    };
    return Object.fromEntries(colonnes.map((k) => [k.cle, k.masquee ? null : v[k.cle] ?? null]));
  });
  return { colonnes, lignes, total: lignes.length };
}

const FORMAT_XLSX: Record<string, ColonneExport["format"]> = { texte: "texte", date: "texte", entier: "entier", decimal: "decimal", euro: "euro2" };
export async function exporterExcel(db: Db, a: Acteur, d: Definition, p: Parametres, titre: string, idRapport?: number): Promise<Uint8Array | null> {
  if (!peutReporter(a) || !d.colonnes.length) return null;
  const r = await executer(db, a, d, p);
  const fr = (s: Valeur) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split("-").reverse().join("/") : s);
  const cols = r.colonnes.filter((c) => !c.masquee);
  const contenu = await genererXlsx(titre, [
    { nom: "Rapport", colonnes: cols.map((c) => ({ titre: c.libelle, cle: c.cle, format: FORMAT_XLSX[c.format], largeur: Math.max(12, Math.min(40, c.libelle.length + 4)) })), lignes: r.lignes.map((l) => Object.fromEntries(cols.map((c) => [c.cle, fr(l[c.cle])]))) },
    { nom: "Paramètres", colonnes: [{ titre: "Paramètre", cle: "k", largeur: 28 }, { titre: "Valeur", cle: "v", largeur: 60 }], lignes: [
      { k: "Rapport", v: titre }, { k: "Généré le", v: new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris" }) },
      besoinPeriode(d) ? { k: "Période", v: `du ${fr(p.debut)} au ${fr(p.fin)}` } : { k: "Données au", v: String(fr(p.date)) },
      { k: "Population", v: d.population }, ...Object.entries(d.filtres).map(([k, v]) => ({ k: `Filtre ${k}`, v })), { k: "Lignes", v: String(r.total) },
      ...(r.colonnes.some((c) => c.masquee) ? [{ k: "Colonnes non exportées", v: r.colonnes.filter((c) => c.masquee).map((c) => c.libelle).join(", ") + " (réservées aux RH)" }] : []),
    ] },
  ]);
  if (idRapport) await db.update(rapports).set({ derniereGeneration: new Date() }).where(eq(rapports.id, idRapport));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "reporting_export", objet: titre.slice(0, 100), detail: { lignes: r.total, colonnes: cols.length } });
  return contenu;
}

/** Destinataires possibles d'un partage : RH et managers actifs (avec leur service). */
export async function destinataires(db: Db) {
  return (await db.select({ id: utilisateurs.id, role: utilisateurs.role, prenom: collaborateurs.prenom, nom: collaborateurs.nom, service: collaborateurs.codeService })
    .from(utilisateurs).innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, utilisateurs.idCollaborateur))
    .where(and(eq(utilisateurs.actif, true), inArray(utilisateurs.role, ["RH_ADMIN", "MANAGER"]))))
    .sort((x, y) => x.nom.localeCompare(y.nom, "fr"));
}
async function serviceDe(db: Db, a: Acteur) {
  if (a.idCollaborateur === null) return null;
  const [c] = await db.select({ s: collaborateurs.codeService }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, a.idCollaborateur));
  return c?.s ?? null;
}

/** Rapports de l'acteur et rapports partagés avec lui (directement ou via son service). */
export async function mesRapports(db: Db, a: Acteur) {
  if (!peutReporter(a)) return { miens: [], partages: [] };
  const service = await serviceDe(db, a);
  const tous = await db.select({ r: rapports, prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(rapports)
    .innerJoin(utilisateurs, eq(utilisateurs.id, rapports.idProprietaire)).leftJoin(collaborateurs, eq(collaborateurs.idCollaborateur, utilisateurs.idCollaborateur))
    .where(or(eq(rapports.idProprietaire, a.idUtilisateur), sql`${rapports.partageUtilisateurs} @> ${JSON.stringify([a.idUtilisateur])}::jsonb`, service ? sql`${rapports.partageServices} @> ${JSON.stringify([service])}::jsonb` : sql`false`,
      service && a.role === "MANAGER" ? sql`${rapports.partageServices} @> ${JSON.stringify([`${service}:managers`])}::jsonb` : sql`false`))
    .orderBy(desc(rapports.modifieLe));
  const proprio = (x: (typeof tous)[number]) => (x.nom ? `${x.prenom} ${x.nom}` : "Administrateur RH");
  return { miens: tous.filter((x) => x.r.idProprietaire === a.idUtilisateur).map((x) => x.r), partages: tous.filter((x) => x.r.idProprietaire !== a.idUtilisateur).map((x) => ({ ...x.r, proprietaire: proprio(x) })) };
}

export async function lireRapport(db: Db, a: Acteur, id: number) {
  if (!peutReporter(a)) return null;
  const [r] = await db.select().from(rapports).where(eq(rapports.id, id));
  if (!r) return null;
  const service = await serviceDe(db, a);
  const visible = r.idProprietaire === a.idUtilisateur || r.partageUtilisateurs.includes(a.idUtilisateur) || (!!service && (r.partageServices.includes(service) || (a.role === "MANAGER" && r.partageServices.includes(`${service}:managers`))));
  return visible ? { rapport: r, proprietaire: r.idProprietaire === a.idUtilisateur } : null;
}

type Saisie = { titre: string; description?: string; definition: Definition; partageUtilisateurs: number[]; partageServices: string[] };
const nettoyer = (s: Saisie) => ({ titre: s.titre.trim().slice(0, 120), description: (s.description ?? "").trim().slice(0, 500), definition: s.definition, partageUtilisateurs: [...new Set(s.partageUtilisateurs)].filter(Number.isInteger).slice(0, 200), partageServices: [...new Set(s.partageServices)].filter((v) => /^[A-Z]{2,10}(:managers)?$/.test(v)).slice(0, 30) });

async function notifierPartage(db: Db, a: Acteur, id: number, titre: string, avant: { u: number[]; s: string[] }, apres: { u: number[]; s: string[] }) {
  const parService = apres.s.filter((s) => !avant.s.includes(s));
  const viaServices = parService.length ? (await destinataires(db)).filter((d) => parService.some((v) => { const x = partageService(v); return x.service === d.service && (!x.managers || d.role === "MANAGER"); })).map((d) => d.id) : [];
  const nouveaux = [...apres.u.filter((u) => !avant.u.includes(u)), ...viaServices].filter((u) => u !== a.idUtilisateur);
  await notifier(db, nouveaux, { titre: `Rapport partagé avec vous : ${titre}`, message: "Vous pouvez le régénérer et l'exporter depuis Pilotage > Reporting (données limitées à votre périmètre).", lien: `/reporting/${id}` });
}

export async function creerRapport(db: Db, a: Acteur, s: Saisie, idOrigine?: number): Promise<{ ok: true; id: number } | { ok: false; erreur: string }> {
  if (!peutReporter(a)) return { ok: false, erreur: "Accès réservé aux RH et aux managers." };
  const n = nettoyer(s);
  if (!n.titre) return { ok: false, erreur: "Donnez un titre au rapport." };
  if (!n.definition.colonnes.length) return { ok: false, erreur: "Choisissez au moins une colonne." };
  const [r] = await db.insert(rapports).values({ ...n, idProprietaire: a.idUtilisateur, idOrigine: idOrigine ?? null }).returning({ id: rapports.id });
  await notifierPartage(db, a, r.id, n.titre, { u: [], s: [] }, { u: n.partageUtilisateurs, s: n.partageServices });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: idOrigine ? "reporting_duplique" : "reporting_cree", objet: String(r.id), detail: { colonnes: n.definition.colonnes.length } });
  return { ok: true, id: r.id };
}

export async function modifierRapport(db: Db, a: Acteur, id: number, s: Saisie): Promise<{ ok: true; id: number } | { ok: false; erreur: string }> {
  const l = await lireRapport(db, a, id);
  if (!l?.proprietaire) return { ok: false, erreur: "Seul l'auteur peut modifier ce rapport. Enregistrez-le comme nouveau rapport." };
  const n = nettoyer(s);
  if (!n.titre) return { ok: false, erreur: "Donnez un titre au rapport." };
  if (!n.definition.colonnes.length) return { ok: false, erreur: "Choisissez au moins une colonne." };
  await db.update(rapports).set({ ...n, modifieLe: new Date() }).where(eq(rapports.id, id));
  await notifierPartage(db, a, id, n.titre, { u: l.rapport.partageUtilisateurs, s: l.rapport.partageServices }, { u: n.partageUtilisateurs, s: n.partageServices });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "reporting_modifie", objet: String(id), detail: {} });
  return { ok: true, id };
}

export async function supprimerRapport(db: Db, a: Acteur, id: number): Promise<boolean> {
  const l = await lireRapport(db, a, id);
  if (!l?.proprietaire) return false;
  await db.delete(rapports).where(eq(rapports.id, id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "reporting_supprime", objet: String(id), detail: { titre: l.rapport.titre } });
  return true;
}

/** Valeurs proposées dans les filtres (selon le périmètre). */
export async function valeursFiltres(db: Db, a: Acteur) {
  let base = await db.select().from(collaborateurs);
  if (a.role !== "RH_ADMIN") base = base.filter((c) => c.idCollaborateur === a.idCollaborateur || c.idManager === a.idCollaborateur);
  const tri = (x: string[]) => [...new Set(x)].sort((u, v) => u.localeCompare(v, "fr"));
  const idsMgr = new Set(base.map((c) => c.idManager).filter((x): x is number => x !== null));
  const mgr = idsMgr.size ? await db.select({ id: collaborateurs.idCollaborateur, p: collaborateurs.prenom, n: collaborateurs.nom }).from(collaborateurs).where(inArray(collaborateurs.idCollaborateur, [...idsMgr])) : [];
  return {
    service: tri(base.map((c) => c.codeService)), societe: tri(base.map((c) => organisationDe(c).societe)), etablissement: tri(base.map((c) => organisationDe(c).etablissement)),
    csp: tri(base.map((c) => organisationDe(c).csp)), type_contrat: tri(base.map((c) => c.typeContrat)),
    manager: mgr.map((m) => ({ id: String(m.id), nom: `${m.n} ${m.p}` })).sort((x, y) => x.nom.localeCompare(y.nom, "fr")),
    personnes: base.map((c) => ({ id: String(c.idCollaborateur), nom: `${c.nom} ${c.prenom}`, detail: `${c.idCollaborateur} · ${c.intitulePoste}${c.statut === "sorti" ? " (sorti)" : ""}` })).sort((x, y) => x.nom.localeCompare(y.nom, "fr")),
  };
}
