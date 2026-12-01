import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, gtaBadgeages, gtaPlanning, gtaTraitements, gtaVariables, journalAudit, utilisateurs } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { ajouterBadgeage, calculerTemps, definirPlanning, droitGta, periodeCloturee, saisirVariable, variablesDuMois } from "./gta-temps-db";
import { hm, varGta, type PlagePrevue } from "./gta-temps";
import { negatifAutorise } from "./saisie-variable";

/**
 * Saisie en masse GTA (lot 39) : matrice salariés × jours. Chaque application produit un traitement à identifiant unique ;
 * chaque ligne créée porte cet identifiant (traçabilité individuelle) ; un traitement peut être annulé en bloc.
 * Syntaxe des cellules :
 *  - horaires : « 09:00-17:30 » ou « 09:00-17:30/30 » (pause en minutes), « RE » pour un repos ;
 *  - badgeages : « 08:58-12:30,13:00-17:31 » (paires entrée-sortie) ; les badgeages existants du jour sont remplacés ;
 *  - variables : une quantité (virgule ou point) ; « 0 » annule les saisies de la variable ce jour-là.
 */
export type ModeSaisie = "horaires" | "badgeages" | "variables";
export const MODES_EDITABLES: ModeSaisie[] = ["horaires", "badgeages", "variables"];
export type Changement = { id: number; date: string; valeur: string };
export const MAX_CELLULES = 3000;
const HH = "([01]\\d|2[0-3]):[0-5]\\d";
const RE_HORAIRE = new RegExp(`^(${HH})\\s*-\\s*(${HH})(?:\\s*/\\s*(\\d{1,3}))?$`);
const RE_PAIRE = new RegExp(`^(${HH})\\s*-\\s*(${HH})$`);

export type Interpretation =
  | { mode: "horaires"; plage: PlagePrevue }
  | { mode: "badgeages"; mouvements: { heure: string; sens: "E" | "S" }[] }
  | { mode: "variables"; quantite: number };
/** Lit une cellule ; renvoie une erreur lisible si la saisie ne respecte pas la syntaxe du mode. */
export function lireCellule(mode: ModeSaisie, valeur: string, code?: string): Interpretation | { erreur: string } {
  const v = valeur.trim();
  if (mode === "horaires") {
    if (/^(re|repos)$/i.test(v)) return { mode, plage: null };
    const m = RE_HORAIRE.exec(v);
    if (!m) return { erreur: `« ${v} » : horaire attendu au format 09:00-17:30 ou 09:00-17:30/30, ou RE.` };
    return { mode, plage: { debut: m[1], fin: m[3], pause: m[5] ? Number(m[5]) : 0, source: "planning" } };
  }
  if (mode === "badgeages") {
    const paires = v.split(/[,;]+/).map((x) => x.trim()).filter(Boolean);
    if (!paires.length) return { erreur: "Badgeages vides." };
    const mouvements: { heure: string; sens: "E" | "S" }[] = [];
    for (const p of paires) { const m = RE_PAIRE.exec(p); if (!m) return { erreur: `« ${p} » : paire entrée-sortie attendue (08:58-12:30).` }; mouvements.push({ heure: m[1], sens: "E" }, { heure: m[3], sens: "S" }); }
    return { mode, mouvements };
  }
  const q = Number(v.replace(",", ".").replace(/\s/g, ""));
  if (!Number.isFinite(q)) return { erreur: `« ${v} » : nombre attendu.` };
  if (q < 0 && !negatifAutorise(code)) return { erreur: `« ${v} » : la quantité ne peut pas être négative (0 annule la saisie du jour).` };
  return { mode, quantite: q };
}

export type LignePrevisu = { id: number; nom: string; date: string; ancien: string; nouveau: string; erreur: string | null; anomalies: string[]; deltaValide: number };
export type Previsualisation = {
  lignes: LignePrevisu[]; salaries: number; jours: number; cellules: number; ajouts: number; remplacements: number; erreurs: number; anomalies: number;
  compteurs: { valideAvant: number; valideApres: number; hsAvant: number; hsApres: number }; paie: { code: string; libelle: string; avant: number; apres: number }[];
};

async function etatActuel(db: Db, mode: ModeSaisie, code: string, ids: number[], debut: string, fin: string, aujourdhui: string) {
  const calc = await calculerTemps(db, ids, debut, fin, aujourdhui);
  const val = (id: number, date: string): string => {
    const d = calc.get(id); if (!d) return "";
    const j = d.jours.find((x) => x.date === date); if (!j) return "";
    if (mode === "horaires") return j.plage ? `${j.plage.debut}-${j.plage.fin}/${j.plage.pause}` : "RE";
    if (mode === "badgeages") return j.segments.map((s) => `${hhmm(s.debut)}-${hhmm(s.fin)}`).join(",");
    const q = d.variables.filter((x) => x.date === date && x.code === code && x.statut !== "rejete").reduce((s, x) => s + Number(x.quantite), 0);
    return q ? String(q).replace(".", ",") : "";
  };
  return { calc, val };
}
const hhmm = (m: number) => { const x = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };

async function verifier(db: Db, a: Acteur, mode: ModeSaisie, code: string, ch: Changement[]): Promise<string | null> {
  if (a.role === "COLLABORATEUR") return "La saisie en masse est réservée aux managers et à la RH.";
  if (!MODES_EDITABLES.includes(mode)) return "Mode de saisie non modifiable.";
  if (mode === "variables" && !varGta(code)) return "Choisissez une variable du catalogue.";
  if (!ch.length) return "Aucune cellule modifiée.";
  if (ch.length > MAX_CELLULES) return `Trop de cellules (${ch.length}) : ${MAX_CELLULES} au plus par traitement.`;
  if (ch.some((c) => !Number.isInteger(c.id) || !/^\d{4}-\d{2}-\d{2}$/.test(c.date) || typeof c.valeur !== "string" || c.valeur.length > 200)) return "Données de saisie invalides.";
  return null;
}

/** Prévisualisation : anciennes et nouvelles valeurs, erreurs, anomalies après simulation, effets sur les compteurs et la paie. Rien n'est enregistré. */
export async function previsualiserMasse(db: Db, a: Acteur, mode: ModeSaisie, code: string, ch: Changement[], aujourdhui: string): Promise<Resultat<{ previsu: Previsualisation }>> {
  const e = await verifier(db, a, mode, code, ch);
  if (e) return { ok: false, erreur: e };
  const ids = [...new Set(ch.map((c) => c.id))], dates = ch.map((c) => c.date).sort(), debut = dates[0], fin = dates[dates.length - 1];
  const autorises = new Set<number>();
  for (const id of ids) if (await droitGta(db, a, id, "ecriture")) autorises.add(id);
  const { calc: avant, val } = await etatActuel(db, mode, code, [...autorises], debut, fin, aujourdhui);
  const badgeagesSimules = new Map<number, { date: string; heure: string; sens: "E" | "S" }[]>(), planningSimule = new Map<number, Map<string, PlagePrevue>>();
  const lignes: LignePrevisu[] = [];
  const clotures = new Map<string, boolean>();
  for (const c of ch) {
    const nom = avant.get(c.id) ? `${avant.get(c.id)!.c.prenom} ${avant.get(c.id)!.c.nom}` : String(c.id);
    const mois = c.date.slice(0, 7);
    if (!clotures.has(mois)) clotures.set(mois, await periodeCloturee(db, c.date));
    const ancien = autorises.has(c.id) ? val(c.id, c.date) : "";
    let erreur: string | null = !autorises.has(c.id) ? "Salarié hors de votre périmètre." : clotures.get(mois) ? "Période GTA clôturée." : null;
    const lu = lireCellule(mode, c.valeur, code);
    if (!erreur && "erreur" in lu) erreur = lu.erreur;
    if (!erreur && !("erreur" in lu)) {
      if (lu.mode === "badgeages") badgeagesSimules.set(c.id, [...(badgeagesSimules.get(c.id) ?? []), ...lu.mouvements.map((m) => ({ date: c.date, ...m }))]);
      if (lu.mode === "horaires") { const m = planningSimule.get(c.id) ?? new Map(); m.set(c.date, lu.plage); planningSimule.set(c.id, m); }
      if (lu.mode === "variables" && lu.quantite < 0 && !varGta(code)?.signe) erreur = "Quantité négative non autorisée pour cette variable.";
    }
    lignes.push({ id: c.id, nom, date: c.date, ancien, nouveau: c.valeur.trim(), erreur, anomalies: [], deltaValide: 0 });
  }
  const apres = mode === "variables" ? avant : await calculerTemps(db, [...autorises], debut, fin, aujourdhui, { badgeagesSimules, planningSimule });
  let valideAvant = 0, valideApres = 0, hsAvant = 0, hsApres = 0;
  for (const l of lignes) {
    if (l.erreur) continue;
    const ja = avant.get(l.id)?.jours.find((j) => j.date === l.date), jp = apres.get(l.id)?.jours.find((j) => j.date === l.date);
    if (ja && jp) { l.deltaValide = jp.valide - ja.valide; l.anomalies = jp.anomalies.filter((x) => x.niveau !== "information").map((x) => x.message); }
  }
  for (const id of autorises) {
    const da = avant.get(id), dp = apres.get(id);
    if (!da || !dp) continue;
    valideAvant += da.jours.reduce((s, j) => s + j.valide, 0); valideApres += dp.jours.reduce((s, j) => s + j.valide, 0);
    hsAvant += da.semaines.reduce((s, w) => s + w.hs25 + w.hs50 + w.hc10 + w.hc25, 0); hsApres += dp.semaines.reduce((s, w) => s + w.hs25 + w.hs50 + w.hc10 + w.hc25, 0);
  }
  // effet sur les variables de paie du mois (par code)
  const paieMap = new Map<string, { avant: number; apres: number }>();
  const mois = [...new Set(lignes.map((l) => l.date.slice(0, 7)))];
  for (const id of autorises) for (const m of mois) {
    const [an, mo] = m.split("-").map(Number);
    for (const v of variablesDuMois(avant.get(id)!, an, mo)) { const x = paieMap.get(v.code) ?? { avant: 0, apres: 0 }; x.avant += v.quantite; paieMap.set(v.code, x); }
    for (const v of variablesDuMois(apres.get(id)!, an, mo)) { const x = paieMap.get(v.code) ?? { avant: 0, apres: 0 }; x.apres += v.quantite; paieMap.set(v.code, x); }
  }
  if (mode === "variables") for (const l of lignes) if (!l.erreur) { const q = Number(l.nouveau.replace(",", ".")), old = Number((l.ancien || "0").replace(",", ".")); const x = paieMap.get(code) ?? { avant: 0, apres: 0 }; x.apres += q === 0 ? -old : q; paieMap.set(code, x); }
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const ok = lignes.filter((l) => !l.erreur);
  return { ok: true, previsu: {
    lignes, salaries: new Set(ok.map((l) => l.id)).size, jours: new Set(ok.map((l) => l.date)).size, cellules: ok.length,
    ajouts: ok.filter((l) => !l.ancien).length, remplacements: ok.filter((l) => !!l.ancien && l.ancien !== l.nouveau).length, erreurs: lignes.length - ok.length,
    anomalies: ok.filter((l) => l.anomalies.length).length,
    compteurs: { valideAvant, valideApres, hsAvant, hsApres },
    paie: [...paieMap.entries()].filter(([, x]) => Math.abs(x.avant - x.apres) > 0.001).map(([c, x]) => ({ code: c, libelle: varGta(c)?.libelle ?? c, avant: r2(x.avant), apres: r2(x.apres) })),
  } };
}

/** Application : un traitement à identifiant unique ; les cellules en erreur sont ignorées et listées ; tout est journalisé. */
export async function appliquerMasse(db: Db, a: Acteur, mode: ModeSaisie, code: string, ch: Changement[], commentaire: string, description: string): Promise<Resultat<{ id: string; appliques: number; erreurs: string[] }>> {
  const e = await verifier(db, a, mode, code, ch);
  if (e) return { ok: false, erreur: e };
  if (commentaire.trim().length < 3) return { ok: false, erreur: "Un commentaire collectif est obligatoire (motif de la saisie)." };
  const id = randomUUID(), erreurs: string[] = [], changements: { id: number; date: string; valeur: string; crees: number[]; remplaces: number[]; annules: number[] }[] = [];
  let appliques = 0;
  for (const c of ch) {
    const lu = lireCellule(mode, c.valeur, code);
    if ("erreur" in lu) { erreurs.push(`${c.id} le ${c.date} : ${lu.erreur}`); continue; }
    const trace = { id: c.id, date: c.date, valeur: c.valeur.trim(), crees: [] as number[], remplaces: [] as number[], annules: [] as number[] };
    if (lu.mode === "horaires") {
      const [ex] = await db.select({ id: gtaPlanning.id }).from(gtaPlanning).where(and(eq(gtaPlanning.idCollaborateur, c.id), eq(gtaPlanning.date, c.date), eq(gtaPlanning.statut, "actif")));
      const r = await definirPlanning(db, a, { idCollaborateur: c.id, date: c.date, debut: lu.plage?.debut ?? null, fin: lu.plage?.fin ?? null, pause: lu.plage?.pause ?? 0, activite: "", rayon: "", motif: commentaire }, { idTraitement: id });
      if (!r.ok) { erreurs.push(`${c.id} le ${c.date} : ${r.erreur}`); continue; }
      trace.crees.push(r.id); if (ex) trace.remplaces.push(ex.id);
    } else if (lu.mode === "badgeages") {
      if (!(await droitGta(db, a, c.id, "ecriture")) || (await periodeCloturee(db, c.date))) { erreurs.push(`${c.id} le ${c.date} : hors périmètre ou période clôturée.`); continue; }
      const exist = await db.select({ id: gtaBadgeages.id }).from(gtaBadgeages).where(and(eq(gtaBadgeages.idCollaborateur, c.id), eq(gtaBadgeages.date, c.date), eq(gtaBadgeages.statut, "actif")));
      let ko: string | null = null;
      for (const m of lu.mouvements) { const r = await ajouterBadgeage(db, a, { idCollaborateur: c.id, date: c.date, heure: m.heure, sens: m.sens, terminal: "Saisie en masse", motif: commentaire }, { origine: "saisie_masse", idTraitement: id }); if (!r.ok) { ko = r.erreur; break; } trace.crees.push(r.id); }
      if (ko) { if (trace.crees.length) await db.update(gtaBadgeages).set({ statut: "supprime" }).where(inArray(gtaBadgeages.id, trace.crees)); erreurs.push(`${c.id} le ${c.date} : ${ko}`); continue; }
      if (exist.length) { await db.update(gtaBadgeages).set({ statut: "remplace" }).where(inArray(gtaBadgeages.id, exist.map((x) => x.id))); trace.remplaces.push(...exist.map((x) => x.id)); }
    } else {
      const exist = await db.select({ id: gtaVariables.id }).from(gtaVariables).where(and(eq(gtaVariables.idCollaborateur, c.id), eq(gtaVariables.date, c.date), eq(gtaVariables.code, code), inArray(gtaVariables.statut, ["saisi", "valide"])));
      if (lu.quantite !== 0) {
        const r = await saisirVariable(db, a, { idCollaborateur: c.id, date: c.date, code, quantite: lu.quantite, commentaire }, { idTraitement: id, origine: "saisie_masse" });
        if (!r.ok) { erreurs.push(`${c.id} le ${c.date} : ${r.erreur}`); continue; }
        trace.crees.push(r.id);
      } else if (!(await droitGta(db, a, c.id, "ecriture")) || (await periodeCloturee(db, c.date))) { erreurs.push(`${c.id} le ${c.date} : hors périmètre ou période clôturée.`); continue; }
      if (exist.length) { await db.update(gtaVariables).set({ statut: "annule" }).where(inArray(gtaVariables.id, exist.map((x) => x.id))); trace.annules.push(...exist.map((x) => x.id)); }
    }
    changements.push(trace); appliques++;
  }
  if (!appliques) return { ok: false, erreur: `Aucune cellule appliquée. ${erreurs.slice(0, 5).join(" ")}` };
  await db.insert(gtaTraitements).values({ id, mode, description: description.slice(0, 300) || `Saisie en masse (${mode}${mode === "variables" ? ` ${code}` : ""})`, perimetre: { code, commentaire: commentaire.trim(), changements, erreurs }, nbLignes: appliques, idAuteur: a.idUtilisateur });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "gta_saisie_masse", objet: `gta-traitement:${id}`, detail: { mode, code, cellules: appliques, erreurs: erreurs.length, commentaire: commentaire.trim() } });
  return { ok: true, id, appliques, erreurs };
}

/** Annulation d'un traitement complet : les lignes créées sont retirées, les lignes remplacées ou annulées sont rétablies. */
export async function annulerTraitement(db: Db, a: Acteur, id: string, motif: string): Promise<Resultat<{ lignes: number }>> {
  if (a.role === "COLLABORATEUR") return { ok: false, erreur: "Action non autorisée." };
  const [t] = await db.select().from(gtaTraitements).where(eq(gtaTraitements.id, id));
  if (!t) return { ok: false, erreur: "Traitement introuvable." };
  if (t.statut === "annule") return { ok: false, erreur: "Traitement déjà annulé." };
  if (a.role !== "RH_ADMIN" && t.idAuteur !== a.idUtilisateur) return { ok: false, erreur: "Seuls l'auteur du traitement et la RH peuvent l'annuler." };
  if (motif.trim().length < 3) return { ok: false, erreur: "Motif d'annulation obligatoire." };
  const p = t.perimetre as { changements: { id: number; date: string; crees: number[]; remplaces: number[]; annules: number[] }[] };
  for (const c of p.changements) if (await periodeCloturee(db, c.date)) return { ok: false, erreur: `Le traitement touche une période clôturée (${c.date}) : rouvrez-la d'abord.` };
  let lignes = 0;
  for (const c of p.changements) {
    if (t.mode === "horaires") {
      if (c.crees.length) await db.update(gtaPlanning).set({ statut: "annule" }).where(inArray(gtaPlanning.id, c.crees));
      if (c.remplaces.length) await db.update(gtaPlanning).set({ statut: "actif" }).where(inArray(gtaPlanning.id, c.remplaces));
    } else if (t.mode === "badgeages") {
      if (c.crees.length) await db.update(gtaBadgeages).set({ statut: "supprime", motif: `Annulation du traitement ${id} : ${motif.trim()}` }).where(inArray(gtaBadgeages.id, c.crees));
      if (c.remplaces.length) await db.update(gtaBadgeages).set({ statut: "actif" }).where(inArray(gtaBadgeages.id, c.remplaces));
    } else {
      if (c.crees.length) await db.update(gtaVariables).set({ statut: "annule" }).where(inArray(gtaVariables.id, c.crees));
      if (c.annules.length) await db.update(gtaVariables).set({ statut: "saisi" }).where(inArray(gtaVariables.id, c.annules));
    }
    lignes++;
  }
  await db.update(gtaTraitements).set({ statut: "annule", idAnnuleur: a.idUtilisateur, annuleLe: new Date() }).where(eq(gtaTraitements.id, id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "gta_traitement_annule", objet: `gta-traitement:${id}`, detail: { lignes, motif: motif.trim() } });
  return { ok: true, lignes };
}

export async function listerTraitements(db: Db, a: Acteur, limite = 20) {
  if (a.role === "COLLABORATEUR") return [];
  const rows = await db.select({ t: gtaTraitements, email: utilisateurs.email }).from(gtaTraitements).leftJoin(utilisateurs, eq(utilisateurs.id, gtaTraitements.idAuteur)).orderBy(desc(gtaTraitements.creeLe)).limit(limite);
  return rows.filter((r) => a.role === "RH_ADMIN" || r.t.idAuteur === a.idUtilisateur);
}
export { hm };

// ───────────── Matrice (affichage, export) ─────────────
export type ModeAffichage = "horaires" | "badgeages" | "absences" | "variables" | "compteurs" | "anomalies";
export const MODES: Record<ModeAffichage, string> = { horaires: "Horaires (planning)", badgeages: "Badgeages", absences: "Absences", variables: "Variables", compteurs: "Compteurs (temps validé)", anomalies: "Anomalies" };
export type Cellule = { valeur: string; code: string; classe: string; titre: string; plageMin: number; travaille: boolean; verrou: boolean };
export type LigneMatrice = { id: number; nom: string; service: string; etablissement?: string; societe?: string; manager?: string; cellules: Record<string, Cellule> };
export type OptionsMatrice = { mode: ModeAffichage; code: string; debut: string; fin: string; service?: string; manager?: number; ids?: number[]; jours?: number[]; travaillesSeulement?: boolean;
  etablissement?: string; societe?: string; q?: string; tri?: "nom" | "service" | "etablissement" | "societe" | "manager" };
export const TRIS_MATRICE = { nom: "Salarié", service: "Service", etablissement: "Établissement", societe: "Entreprise", manager: "Manager" } as const;
export const MAX_JOURS = 62, MAX_SALARIES = 150;

export async function matrice(db: Db, a: Acteur, o: OptionsMatrice, aujourdhui: string): Promise<{ dates: string[]; lignes: LigneMatrice[]; tronque: boolean }> {
  const { salariesGta } = await import("./gta-temps-db");
  const { ajouterJours } = await import("./gta");
  const { ORDRE_NIVEAU } = await import("./gta-temps");
  const { demandesAbsence } = await import("@/db/schema");
  const { lte, gte } = await import("drizzle-orm");
  const { organisationDe } = await import("./organisation");
  const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const tousCollab = await salariesGta(db, a, { service: o.service, manager: o.manager, ids: o.ids });
  const noms = new Map((await db.select({ id: collaborateurs.idCollaborateur, p: collaborateurs.prenom, n: collaborateurs.nom }).from(collaborateurs)).map((x) => [x.id, `${x.n} ${x.p}`]));
  const org = (c: (typeof tousCollab)[number]) => ({ ...organisationDe(c), manager: c.idManager ? noms.get(c.idManager) ?? "" : "" });
  const q = norm(o.q ?? "").trim();
  const tous = tousCollab.filter((c) => c.dateEmbauche <= o.fin && (!c.dateSortie || c.dateSortie >= o.debut))
    .filter((c) => { const g = org(c); return (!o.etablissement || g.etablissement === o.etablissement) && (!o.societe || g.societe === o.societe) && (!q || norm(`${c.prenom} ${c.nom} ${c.idCollaborateur}`).includes(q)); });
  if (o.tri && o.tri !== "nom") { const k = (c: (typeof tous)[number]) => o.tri === "service" ? c.codeService : (org(c)[o.tri as "etablissement" | "societe" | "manager"] ?? ""); tous.sort((x, y) => k(x).localeCompare(k(y), "fr") || x.nom.localeCompare(y.nom, "fr")); }
  const sal = tous.slice(0, MAX_SALARIES);
  let dates: string[] = [];
  for (let d = o.debut; d <= o.fin && dates.length < MAX_JOURS; d = ajouterJours(d, 1)) dates.push(d);
  if (o.jours?.length) dates = dates.filter((d) => o.jours!.includes(((new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7) + 1));
  const calc = await calculerTemps(db, sal.map((c) => c.idCollaborateur), o.debut, o.fin, aujourdhui);
  const abs = sal.length ? await db.select().from(demandesAbsence).where(and(inArray(demandesAbsence.idCollaborateur, sal.map((c) => c.idCollaborateur)), inArray(demandesAbsence.statut, ["validee", "soumise"]), lte(demandesAbsence.dateDebut, o.fin), gte(demandesAbsence.dateFin, o.debut))) : [];
  const COURT: Record<string, string> = { CP: "CP", RTT: "RTT", Maladie: "MAL", "Absence non rémunérée": "ANR", Autre: "AUT", "Congé Compte Épargne Temps": "CET", "Congé Événement familial": "EVF", "Activité syndicale": "SYN" };
  const lignes: LigneMatrice[] = [];
  for (const c of sal) {
    const d = calc.get(c.idCollaborateur); if (!d) continue;
    const cellules: Record<string, Cellule> = {};
    for (const date of dates) {
      const j = d.jours.find((x) => x.date === date)!;
      const st = d.statuts.get(date)?.statut;
      const valide = st === "valide_manager" || st === "valide_gta";
      const a1 = abs.find((x) => x.idCollaborateur === c.idCollaborateur && x.dateDebut <= date && x.dateFin >= date);
      const pire = j.anomalies.filter((x) => x.niveau !== "information").sort((x, y) => ORDRE_NIVEAU[y.niveau] - ORDRE_NIVEAU[x.niveau])[0];
      const plageMin = j.theorique;
      let classe = !j.plage && !j.segments.length ? "cel-repos" : a1?.statut === "validee" && a1.type === "CP" ? "cel-cp" : a1?.statut === "validee" && a1.type === "RTT" ? "cel-rtt" : pire?.niveau === "bloquante" ? "cel-bloquante" : pire && date <= aujourdhui ? "cel-anomalie" : valide ? "cel-valide" : a1?.statut === "soumise" ? "cel-avalider" : j.segments.length || j.plage ? "cel-vide" : "cel-vide";
      if (classe === "cel-vide" && j.segments.length) classe = "cel-avalider";
      const etat = valide ? "validée" : st === "rejete" ? "rejetée" : "à valider";
      let valeur = "", code = "";
      switch (o.mode) {
        case "horaires": valeur = j.plage ? `${j.plage.debut}-${j.plage.fin}/${j.plage.pause}` : "RE"; code = j.plage ? (j.plage.source === "planning" ? "PL" : "CY") : "RE"; break;
        case "badgeages": valeur = j.segments.map((s) => `${hhmm(s.debut)}-${hhmm(s.fin)}`).join(","); code = j.segments.length ? "TR" : j.plage ? "—" : "RE"; break;
        case "absences": valeur = a1 ? `${COURT[a1.type] ?? "AUT"}${a1.statut === "soumise" ? "?" : ""}` : ""; code = valeur || (j.plage ? "" : "RE"); break;
        case "variables": { const q = d.variables.filter((x) => x.date === date && x.code === o.code && x.statut !== "rejete").reduce((s, x) => s + Number(x.quantite), 0); valeur = q ? String(q).replace(".", ",") : ""; code = valeur; break; }
        case "compteurs": valeur = j.valide ? hm(j.valide) : ""; code = valeur; break;
        case "anomalies": valeur = pire && date <= aujourdhui ? pire.code : ""; code = pire && date <= aujourdhui ? (pire.niveau === "bloquante" ? "BLQ" : "ANO") : ""; break;
      }
      const titre = `${c.prenom} ${c.nom}, ${date.split("-").reverse().join("/")} : ${j.plage ? `prévu ${j.plage.debut}-${j.plage.fin}` : "repos"}${j.segments.length ? `, réalisé ${hm(j.valide)}` : ""}${a1 ? `, ${a1.type}${a1.statut === "soumise" ? " (demandée)" : ""}` : ""}${pire && date <= aujourdhui ? `, ${pire.message}` : ""} ; journée ${etat}`;
      cellules[date] = { valeur, code, classe, titre, plageMin, travaille: !!j.plage, verrou: valide && a.role !== "RH_ADMIN" };
    }
    const g = org(c);
    lignes.push({ id: c.idCollaborateur, nom: `${c.nom} ${c.prenom}`, service: c.codeService, etablissement: g.etablissement, societe: g.societe, manager: g.manager, cellules });
  }
  if (o.travaillesSeulement) for (const l of lignes) for (const d of Object.keys(l.cellules)) if (!l.cellules[d].travaille) l.cellules[d].verrou = true;
  return { dates, lignes, tronque: tous.length > sal.length };
}

/** Lecture d'un fichier XLSX au format de l'export (Matricule, Nom, puis une colonne par date JJ/MM/AAAA). */
export async function lireXlsxMasse(buffer: ArrayBuffer): Promise<{ changements: Changement[]; erreurs: string[] }> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buffer); } catch { return { changements: [], erreurs: ["Fichier XLSX illisible."] }; }
  const ws = wb.worksheets[0];
  if (!ws) return { changements: [], erreurs: ["Classeur vide."] };
  const entete = (ws.getRow(1).values as unknown[]).slice(1).map((x) => String(x ?? "").trim());
  const colsDates = entete.map((h, i) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(h); return m ? { i: i + 1, date: `${m[3]}-${m[2]}-${m[1]}` } : null; }).filter((x): x is { i: number; date: string } => !!x);
  if (!/matricule/i.test(entete[0] ?? "") || !colsDates.length) return { changements: [], erreurs: ["En-tête attendu : Matricule, Nom, puis des dates au format JJ/MM/AAAA (utilisez l'export comme modèle)."] };
  const changements: Changement[] = [], erreurs: string[] = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const id = Number(row.getCell(1).value);
    if (!Number.isInteger(id)) { erreurs.push(`Ligne ${n} : matricule invalide.`); return; }
    for (const c of colsDates) { const v = row.getCell(c.i).value; const s = v === null || v === undefined ? "" : String(typeof v === "object" && "text" in (v as object) ? (v as { text: string }).text : v).trim(); if (s) changements.push({ id, date: c.date, valeur: s }); }
  });
  if (changements.length > MAX_CELLULES) return { changements: [], erreurs: [`Trop de cellules (${changements.length}) : ${MAX_CELLULES} au plus.`] };
  return { changements, erreurs };
}
