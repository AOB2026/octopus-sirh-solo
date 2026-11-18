import { and, desc, eq, inArray, isNull, like, or, gt } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, infosPersonnelles, journalAudit, mobiliteChoix, paieDossiers, paieElements, parametres } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { ajouterJours } from "./gta";
import { etablissement } from "./organisation";
import { PRIX_REPLI, SITES, estMode, estimationRoutiere, indicateursRse, simuler, type Entree, type Mode, type PrixCarburant } from "./mobilite";
import { notifier, utilisateursDeCollaborateurs, utilisateursRH } from "./notifications-db";

/**
 * Prime mobilité (lot 50) : données externes (prix du carburant, itinéraire), choix du salarié, validation N+1, intégration en paie.
 * Les appels externes sont limités à un par jour (prix) ou par adresse (distance), avec délai court et valeur de repli :
 * l'application reste utilisable sans réseau. MOBILITE_HORS_LIGNE=1 désactive tout appel (tests).
 */
const horsLigne = () => process.env.MOBILITE_HORS_LIGNE === "1";
async function lireJson(url: string, ms = 4000): Promise<unknown> {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { signal: c.signal, headers: { accept: "application/json" } }); if (!r.ok) throw new Error(String(r.status)); return await r.json(); }
  finally { clearTimeout(t); }
}
async function lireParam(db: Db, cle: string): Promise<string | null> { const [p] = await db.select().from(parametres).where(eq(parametres.cle, cle)); return p?.valeur ?? null; }
async function ecrireParam(db: Db, cle: string, valeur: string, description: string) {
  await db.insert(parametres).values({ cle, valeur, description }).onConflictDoUpdate({ target: parametres.cle, set: { valeur } });
}
const aujourdhui = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

/** Prix moyen du jour en Île-de-France (flux officiel « Prix des carburants », data.economie.gouv.fr), mis en cache une fois par jour. */
export async function prixCarburant(db: Db): Promise<PrixCarburant> {
  const jour = aujourdhui();
  const cache = await lireParam(db, "mobilite_prix_carburant");
  const c = cache ? (JSON.parse(cache) as PrixCarburant & { essai?: string }) : null;
  if (c && (c.date === jour || c.essai === jour)) return c.gazole ? c : PRIX_REPLI;
  if (horsLigne()) return c?.gazole ? c : PRIX_REPLI;
  try {
    const url = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records?select="
      + encodeURIComponent("avg(gazole_prix) as gazole, avg(e10_prix) as e10, avg(sp95_prix) as sp95")
      + "&where=" + encodeURIComponent('code_region="11"');
    const j = (await lireJson(url)) as { results?: { gazole?: number; e10?: number; sp95?: number }[] };
    const r = j.results?.[0];
    const gazole = Number(r?.gazole), sp = Number(r?.e10 ?? r?.sp95);
    if (!(gazole > 0.5 && gazole < 5 && sp > 0.5 && sp < 5)) throw new Error("réponse inattendue");
    const p: PrixCarburant = { gazole: Math.round(gazole * 1000) / 1000, sp95e10: Math.round(sp * 1000) / 1000, date: jour, source: "prix moyen Île-de-France, data.economie.gouv.fr" };
    await ecrireParam(db, "mobilite_prix_carburant", JSON.stringify(p), "Prix moyen des carburants du jour (prime mobilité)");
    return p;
  } catch {
    const p = { ...(c?.gazole ? c : PRIX_REPLI), essai: jour, source: c?.gazole ? `${c.source} (dernier relevé connu)` : PRIX_REPLI.source };
    await ecrireParam(db, "mobilite_prix_carburant", JSON.stringify(p), "Prix moyen des carburants du jour (prime mobilité)");
    return p;
  }
}

/** Distance domicile-travail : géocodage de l'adresse (Géoplateforme IGN) puis itinéraire routier (OSRM), sinon estimation (vol d'oiseau × 1,3). */
export async function distanceDomicileTravail(db: Db, idCollaborateur: number): Promise<{ km: number; source: "itineraire" | "estimation"; site: string; adresse: string } | null> {
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idCollaborateur));
  const [ip] = await db.select().from(infosPersonnelles).where(eq(infosPersonnelles.idCollaborateur, idCollaborateur));
  if (!c || !ip?.adresse || !ip.codePostal) return null;
  const site = etablissement(c.codeService, c.idCollaborateur), dest = SITES[site];
  const adresse = `${ip.adresse}, ${ip.codePostal} ${ip.ville ?? ""}`.trim();
  const cle = `mobilite_distance_${idCollaborateur}`;
  const cache = await lireParam(db, cle);
  if (cache) { const x = JSON.parse(cache); if (x.adresse === adresse && x.site === site) return x; }
  if (horsLigne()) return null;
  try {
    const g = (await lireJson(`https://data.geopf.fr/geocodage/search?limit=1&q=${encodeURIComponent(adresse)}`)) as { features?: { geometry: { coordinates: [number, number] } }[] };
    const [lon, lat] = g.features?.[0]?.geometry.coordinates ?? [];
    if (typeof lat !== "number" || typeof lon !== "number") return null;
    let km = estimationRoutiere({ lat, lon }, dest), source: "itineraire" | "estimation" = "estimation";
    try {
      const o = (await lireJson(`https://router.project-osrm.org/route/v1/driving/${lon},${lat};${dest.lon},${dest.lat}?overview=false`)) as { routes?: { distance: number }[] };
      if (o.routes?.[0]?.distance) { km = Math.round(o.routes[0].distance / 100) / 10; source = "itineraire"; }
    } catch { /* estimation */ }
    const r = { km, source, site, adresse };
    await ecrireParam(db, cle, JSON.stringify(r), "Distance domicile-travail calculée (prime mobilité)");
    return r;
  } catch { return null; }
}

export type SaisieChoix = { mode: string; distanceKm: number; joursParMois?: number; zones?: string; abonnementMensuel?: number; carburant?: string; consommation?: number; prixVeloAnnuel?: number; sourceDistance: "itineraire" | "estimation" | "saisie" };

export function premierDuMoisSuivant(ref: string): string { const [a, m] = ref.split("-").map(Number); return m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`; }

export async function etatMobilite(db: Db, idCollaborateur: number) {
  const l = await db.select().from(mobiliteChoix).where(eq(mobiliteChoix.idCollaborateur, idCollaborateur)).orderBy(desc(mobiliteChoix.creeLe), desc(mobiliteChoix.id));
  return { valide: l.find((x) => x.statut === "valide") ?? null, enAttente: l.find((x) => x.statut === "soumis") ?? null, historique: l };
}

export async function soumettreChoix(db: Db, a: Acteur, s: SaisieChoix, ref: string): Promise<Resultat<{ id: number }>> {
  if (a.idCollaborateur === null) return { ok: false, erreur: "Compte sans dossier salarié." };
  if (!estMode(s.mode)) return { ok: false, erreur: "Mode de déplacement inconnu." };
  if (!(s.distanceKm > 0 && s.distanceKm <= 200)) return { ok: false, erreur: "Distance domicile-travail entre 0,1 et 200 km attendue." };
  if (s.mode === "train" && !(Number(s.abonnementMensuel) > 0)) return { ok: false, erreur: "Indiquez le prix mensuel de votre abonnement de train." };
  const entree: Entree = { mode: s.mode, distanceKm: s.distanceKm, joursParMois: s.joursParMois, zones: s.zones, abonnementMensuel: s.abonnementMensuel, carburant: (s.carburant as Entree["carburant"]) ?? undefined, consommation: s.consommation, prixVeloAnnuel: s.prixVeloAnnuel };
  const sim = simuler(entree, await prixCarburant(db), ref);
  await db.update(mobiliteChoix).set({ statut: "annule" }).where(and(eq(mobiliteChoix.idCollaborateur, a.idCollaborateur), eq(mobiliteChoix.statut, "soumis")));
  const params: Record<string, string | number> = {};
  for (const [k, v] of Object.entries({ joursParMois: s.joursParMois, zones: s.zones, abonnementMensuel: s.abonnementMensuel, carburant: s.carburant, consommation: s.consommation, prixVeloAnnuel: s.prixVeloAnnuel, abonnement: sim.abonnement })) if (v !== undefined && v !== "" && !(typeof v === "number" && Number.isNaN(v))) params[k] = v;
  const [r] = await db.insert(mobiliteChoix).values({ idCollaborateur: a.idCollaborateur, mode: s.mode, parametres: params, distanceKm: String(s.distanceKm), sourceDistance: s.sourceDistance,
    montantMensuel: String(sim.total), detail: sim.lignes.map((l) => ({ libelle: l.libelle, montant: l.montant, nature: l.nature })) }).returning({ id: mobiliteChoix.id });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "mobilite_choix_soumis", objet: String(r.id), detail: { mode: s.mode } });
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, a.idCollaborateur));
  const dest = c.idManager ? await utilisateursDeCollaborateurs(db, [c.idManager]) : await utilisateursRH(db);
  await notifier(db, dest, { titre: "Choix de mobilité à valider", message: `${c.prenom} ${c.nom}`, lien: "/mobilite" });
  return { ok: true, id: r.id };
}

/** Choix en attente que l'acteur peut décider : le N+1 pour son équipe directe ; la RH pour les personnes sans manager (et en secours). */
export async function choixAValider(db: Db, a: Acteur) {
  const l = await db.select({ ch: mobiliteChoix, prenom: collaborateurs.prenom, nom: collaborateurs.nom, idManager: collaborateurs.idManager })
    .from(mobiliteChoix).innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, mobiliteChoix.idCollaborateur)).where(eq(mobiliteChoix.statut, "soumis")).orderBy(mobiliteChoix.creeLe);
  return l.filter((x) => x.ch.idCollaborateur !== a.idCollaborateur && ((a.idCollaborateur !== null && x.idManager === a.idCollaborateur) || a.role === "RH_ADMIN"));
}

const PREFIXE = "Mobilité : ";
async function appliquerEnPaie(db: Db, ch: typeof mobiliteChoix.$inferSelect, effet: string) {
  const veille = ajouterJours(effet, -1);
  await db.update(paieElements).set({ dateFin: veille }).where(and(eq(paieElements.idCollaborateur, ch.idCollaborateur), like(paieElements.libelle, `${PREFIXE}%`), or(isNull(paieElements.dateFin), gt(paieElements.dateFin, veille))));
  for (const l of ch.detail.filter((x) => x.nature !== "abonnement" && x.montant > 0))
    await db.insert(paieElements).values({ idCollaborateur: ch.idCollaborateur, libelle: `${PREFIXE}${l.libelle}`.slice(0, 80), nature: l.nature, mode: "montant", valeur: String(l.montant), dateDebut: effet });
  const abonnement = Number(ch.parametres.abonnement ?? 0);
  await db.insert(paieDossiers).values({ idCollaborateur: ch.idCollaborateur, abonnementTransport: String(abonnement) })
    .onConflictDoUpdate({ target: paieDossiers.idCollaborateur, set: { abonnementTransport: String(abonnement), modifieLe: new Date() } });
}

export async function deciderChoix(db: Db, a: Acteur, id: number, decision: "valide" | "refuse", motif: string, ref: string): Promise<Resultat> {
  const [x] = (await choixAValider(db, a)).filter((y) => y.ch.id === id);
  if (!x) return { ok: false, erreur: "Choix introuvable, déjà traité ou hors de votre équipe." };
  if (decision === "refuse" && motif.trim().length < 3) return { ok: false, erreur: "Indiquez le motif du refus." };
  const effet = premierDuMoisSuivant(ref);
  if (decision === "valide") {
    await db.update(mobiliteChoix).set({ statut: "remplace" }).where(and(eq(mobiliteChoix.idCollaborateur, x.ch.idCollaborateur), eq(mobiliteChoix.statut, "valide")));
    await appliquerEnPaie(db, x.ch, effet);
  }
  await db.update(mobiliteChoix).set({ statut: decision, motif: motif.trim() || null, idValideur: a.idUtilisateur, valideLe: new Date(), dateEffet: decision === "valide" ? effet : null }).where(eq(mobiliteChoix.id, id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: decision === "valide" ? "mobilite_choix_valide" : "mobilite_choix_refuse", objet: String(id), detail: { idCollaborateur: x.ch.idCollaborateur, mode: x.ch.mode, effet: decision === "valide" ? effet : null } });
  await notifier(db, await utilisateursDeCollaborateurs(db, [x.ch.idCollaborateur]), { titre: decision === "valide" ? "Votre choix de mobilité est validé" : "Votre choix de mobilité est refusé", message: decision === "valide" ? `Appliqué en paie à partir du ${effet.split("-").reverse().join("/")}.` : motif.trim(), lien: "/mobilite" });
  return { ok: true };
}

/** Actualisation mensuelle (RH) : recalcule les primes carburant avec le prix du jour ; nouvelle version si le montant change. */
export async function actualiserPrimesCarburant(db: Db, a: Acteur, ref: string): Promise<Resultat<{ modifies: number }>> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  const prix = await prixCarburant(db), effet = premierDuMoisSuivant(ref);
  const l = await db.select().from(mobiliteChoix).where(and(eq(mobiliteChoix.statut, "valide"), eq(mobiliteChoix.mode, "voiture")));
  let n = 0;
  for (const ch of l) {
    const p = ch.parametres;
    const sim = simuler({ mode: "voiture", distanceKm: Number(ch.distanceKm), joursParMois: Number(p.joursParMois) || undefined, carburant: (p.carburant as Entree["carburant"]) ?? "gazole", consommation: Number(p.consommation) || undefined }, prix, effet);
    if (Math.abs(sim.total - Number(ch.montantMensuel)) < 0.01) continue;
    const [nv] = await db.insert(mobiliteChoix).values({ idCollaborateur: ch.idCollaborateur, mode: ch.mode, parametres: ch.parametres, distanceKm: ch.distanceKm, sourceDistance: ch.sourceDistance,
      montantMensuel: String(sim.total), detail: sim.lignes, statut: "valide", dateEffet: effet, motif: `Actualisation du prix du carburant (${prix.source})`, idValideur: a.idUtilisateur, valideLe: new Date() }).returning();
    await db.update(mobiliteChoix).set({ statut: "remplace" }).where(eq(mobiliteChoix.id, ch.id));
    await appliquerEnPaie(db, nv, effet);
    n++;
  }
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "mobilite_actualisation", objet: effet, detail: { modifies: n, gazole: prix.gazole, sp95e10: prix.sp95e10 } });
  return { ok: true, modifies: n };
}

export async function tableauRse(db: Db, a: Acteur) {
  if (a.role !== "RH_ADMIN") return null;
  const l = await db.select().from(mobiliteChoix).where(eq(mobiliteChoix.statut, "valide"));
  const ind = indicateursRse(l.filter((x) => estMode(x.mode)).map((x) => ({ mode: x.mode as Mode, distanceKm: Number(x.distanceKm), jours: Number(x.parametres.joursParMois) || undefined })));
  const budget = l.reduce((s, x) => s + Number(x.montantMensuel), 0);
  return { ...ind, budgetMensuel: Math.round(budget * 100) / 100 };
}
export async function noms(db: Db, ids: number[]) {
  return ids.length ? db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(collaborateurs).where(inArray(collaborateurs.idCollaborateur, ids)) : [];
}
