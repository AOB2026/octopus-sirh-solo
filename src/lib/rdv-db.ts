import { randomBytes } from "node:crypto";
import { and, asc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, demandesAbsence, journalAudit, rdvCreneaux, rdvFichiers, rdvParticipants, rendezVous } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { ajouterJours } from "./gta";
import { MODALITES, TYPES_RDV, libelleCreneau, lienJitsi, lienVisioValide, suggererCreneaux, jourParis, heureParis } from "./rdv";
import { notifier, utilisateursDeCollaborateurs } from "./notifications-db";
import type { Evenement } from "./calendrier-equipe";
import { TAILLE_MAX_OCTETS, typeReel } from "./adp-db";

/**
 * Gestionnaire de rendez-vous (lot 57). Le manager (ou la RH) propose plusieurs créneaux à un ou plusieurs collaborateurs ;
 * chacun choisit (comme sur une plateforme de prise de rendez-vous) ; l'organisateur valide ; le rendez-vous apparaît alors
 * dans les calendriers. Modifier, reporter ou annuler notifie les personnes concernées. Rien n'est supprimé : historique daté.
 */
type Rdv = typeof rendezVous.$inferSelect;
const r = (e: string) => ({ ok: false as const, erreur: e });
async function nomDe(db: Db, a: Acteur) {
  if (a.idCollaborateur === null) return "Administrateur";
  const [c] = await db.select({ p: collaborateurs.prenom, n: collaborateurs.nom }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, a.idCollaborateur));
  return c ? `${c.p} ${c.n}` : "Administrateur";
}
const trace = (x: Rdv, par: string, action: string, detail?: string) => [...x.historique, { le: new Date().toISOString(), par, action, ...(detail ? { detail } : {}) }];

/** Personnes que l'acteur peut convoquer : son équipe directe (manager) ; tout le personnel en poste (RH). */
export async function invitables(db: Db, a: Acteur) {
  const base = db.select({ id: collaborateurs.idCollaborateur, prenom: collaborateurs.prenom, nom: collaborateurs.nom, poste: collaborateurs.intitulePoste, service: collaborateurs.codeService }).from(collaborateurs);
  if (a.role === "RH_ADMIN") return (await base.where(eq(collaborateurs.statut, "en_poste")).orderBy(asc(collaborateurs.nom))).filter((x) => x.id !== a.idCollaborateur);
  if (a.role === "MANAGER" && a.idCollaborateur !== null) return base.where(and(eq(collaborateurs.idManager, a.idCollaborateur), eq(collaborateurs.statut, "en_poste"))).orderBy(asc(collaborateurs.nom));
  return [];
}

/** Occupation de l'organisateur : créneaux de ses rendez-vous non annulés et jours d'absence (validée ou demandée). */
export async function occupation(db: Db, a: Acteur, depuis: Date, jours = 21) {
  const fin = new Date(depuis.getTime() + jours * 86400000);
  const mes = await db.select({ id: rendezVous.id, statut: rendezVous.statut, retenu: rendezVous.idCreneauRetenu }).from(rendezVous).where(and(eq(rendezVous.idOrganisateur, a.idUtilisateur), ne(rendezVous.statut, "annule")));
  const participe = a.idCollaborateur === null ? [] : await db.select({ id: rdvParticipants.idRdv, cr: rdvParticipants.idCreneau, st: rdvParticipants.statut }).from(rdvParticipants).where(and(eq(rdvParticipants.idCollaborateur, a.idCollaborateur), eq(rdvParticipants.statut, "confirme")));
  const ids = mes.map((x) => x.id);
  const cr = ids.length ? await db.select().from(rdvCreneaux).where(and(inArray(rdvCreneaux.idRdv, ids), eq(rdvCreneaux.actif, true), gte(rdvCreneaux.fin, depuis), lte(rdvCreneaux.debut, fin))) : [];
  const confirmes = new Map(mes.filter((x) => x.statut === "confirme" && x.retenu).map((x) => [x.id, x.retenu]));
  const occupe = cr.filter((c) => !confirmes.has(c.idRdv) || confirmes.get(c.idRdv) === c.id).map((c) => ({ debut: c.debut, fin: c.fin }));
  const idsCr = participe.map((x) => x.cr).filter((x): x is number => x !== null);
  if (idsCr.length) occupe.push(...(await db.select().from(rdvCreneaux).where(inArray(rdvCreneaux.id, idsCr))).map((c) => ({ debut: c.debut, fin: c.fin })));
  const joursAbsent = new Set<string>();
  if (a.idCollaborateur !== null) {
    const abs = await db.select().from(demandesAbsence).where(and(eq(demandesAbsence.idCollaborateur, a.idCollaborateur), inArray(demandesAbsence.statut, ["validee", "soumise"])));
    for (const x of abs) for (let j = x.dateDebut; j <= x.dateFin; j = ajouterJours(j, 1)) joursAbsent.add(j);
  }
  return { occupe, joursAbsent };
}
export async function suggestions(db: Db, a: Acteur, dureeMin: number, maintenant = new Date()) {
  const { occupe, joursAbsent } = await occupation(db, a, maintenant);
  return suggererCreneaux(maintenant, dureeMin, occupe, joursAbsent, 30, 12, 4);
}

export type Fichier = { nom: string; contenu: Buffer };
export type SaisieRdv = { titre: string; type: string; modalite: string; lieu?: string; lienVisio?: string; dureeMin: number; mode: string; message?: string; participants: number[]; creneaux: Date[]; liens?: { libelle: string; url: string }[]; fichiers?: Fichier[] };
export async function creerRdv(db: Db, a: Acteur, s: SaisieRdv, maintenant = new Date()): Promise<Resultat<{ id: number }>> {
  if (a.role === "COLLABORATEUR") return r("Seuls les managers et la RH proposent des rendez-vous.");
  if (s.titre.trim().length < 3) return r("Donnez un objet au rendez-vous.");
  if (!(s.type in TYPES_RDV)) return r("Type de rendez-vous inconnu.");
  if (!(s.modalite in MODALITES)) return r("Modalité inconnue.");
  if (!["collectif", "individuel", "impose"].includes(s.mode)) return r("Choisissez l'organisation du rendez-vous.");
  if (!(s.dureeMin >= 15 && s.dureeMin <= 240)) return r("Durée entre 15 minutes et 4 heures.");
  const autorises = new Set((await invitables(db, a)).map((x) => x.id));
  const parts = [...new Set(s.participants)];
  if (!parts.length) return r("Choisissez au moins un collaborateur.");
  if (parts.some((p) => !autorises.has(p))) return r("Vous ne pouvez convoquer que les membres de votre équipe.");
  const cr = [...new Map(s.creneaux.map((d) => [d.getTime(), d])).values()].sort((x, y) => +x - +y);
  if (!cr.length) return r("Proposez au moins un créneau.");
  if (cr.some((d) => d.getTime() < maintenant.getTime() + 30 * 60000)) return r("Les créneaux doivent être dans le futur.");
  if (s.mode === "individuel" && cr.length < parts.length) return r(`Rendez-vous individuels : proposez au moins un créneau par personne (${parts.length}).`);
  if (s.mode === "impose" && cr.length !== 1) return r("Rendez-vous imposé : choisissez un seul créneau.");
  const liens = lireLiens(s.liens ?? []);
  if (typeof liens === "string") return r(liens);
  const fichiers = verifierFichiers(s.fichiers ?? []);
  if (typeof fichiers === "string") return r(fichiers);
  const { occupe } = await occupation(db, a, maintenant, 120);
  const conflit = cr.find((d) => { const f = new Date(d.getTime() + s.dureeMin * 60000); return occupe.some((o) => o.debut < f && d < o.fin); });
  if (conflit) return r(`Vous êtes déjà pris ${libelleCreneau(conflit, new Date(conflit.getTime() + s.dureeMin * 60000))}.`);
  let lien = s.lienVisio?.trim() || null;
  if (s.modalite === "visio") { if (lien && !lienVisioValide(lien)) return r("Lien de visio non reconnu (Jitsi, Teams, Zoom, Google Meet ou Whereby, en https)."); lien ??= lienJitsi(randomBytes(9).toString("hex")); } else lien = null;
  if (s.modalite === "sur_place" && !(s.lieu ?? "").trim()) return r("Indiquez le lieu du rendez-vous.");
  const nom = await nomDe(db, a);
  const [x] = await db.insert(rendezVous).values({ idOrganisateur: a.idUtilisateur, idCollabOrganisateur: a.idCollaborateur, titre: s.titre.trim().slice(0, 120), type: s.type, modalite: s.modalite, lieu: s.lieu?.trim().slice(0, 200) || null, lienVisio: lien,
    dureeMin: s.dureeMin, mode: s.mode, message: s.message?.trim().slice(0, 1000) || null, liens, historique: [{ le: new Date().toISOString(), par: nom, action: s.mode === "impose" ? "Fixé" : "Proposé", detail: `${cr.length} créneau(x), ${parts.length} invité(s)` }] }).returning();
  const crees = await db.insert(rdvCreneaux).values(cr.map((d) => ({ idRdv: x.id, debut: d, fin: new Date(d.getTime() + s.dureeMin * 60000) }))).returning();
  const impose = s.mode === "impose";
  await db.insert(rdvParticipants).values(parts.map((p) => ({ idRdv: x.id, idCollaborateur: p, ...(impose ? { statut: "confirme", idCreneau: crees[0].id } : {}) })));
  if (impose) await db.update(rendezVous).set({ statut: "confirme", idCreneauRetenu: crees[0].id }).where(eq(rendezVous.id, x.id));
  if (fichiers.length) await db.insert(rdvFichiers).values(fichiers.map((f) => ({ idRdv: x.id, ...f })));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "rdv_propose", objet: String(x.id), detail: { participants: parts.length, creneaux: cr.length, impose, fichiers: fichiers.length } });
  await notifier(db, await utilisateursDeCollaborateurs(db, parts), impose
    ? { titre: `Rendez-vous fixé : ${x.titre}`, message: `${nom} vous convoque ${libelleCreneau(crees[0].debut, crees[0].fin)} · ajouté à votre calendrier`, lien: `/rendez-vous/${x.id}` }
    : { titre: `Rendez-vous proposé : ${x.titre}`, message: `${nom} vous propose ${cr.length} créneau(x). Choisissez celui qui vous convient.`, lien: `/rendez-vous/${x.id}` });
  return { ok: true, id: x.id };
}

export async function lireRdv(db: Db, a: Acteur, id: number) {
  const [x] = await db.select().from(rendezVous).where(eq(rendezVous.id, id));
  if (!x) return null;
  const parts = await db.select({ p: rdvParticipants, prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(rdvParticipants).innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, rdvParticipants.idCollaborateur)).where(eq(rdvParticipants.idRdv, id)).orderBy(asc(collaborateurs.nom));
  const organisateur = x.idOrganisateur === a.idUtilisateur;
  const moi = parts.find((p) => p.p.idCollaborateur === a.idCollaborateur) ?? null;
  if (!organisateur && !moi) return null;
  const creneaux = await db.select().from(rdvCreneaux).where(eq(rdvCreneaux.idRdv, id)).orderBy(asc(rdvCreneaux.debut));
  const [org] = x.idCollabOrganisateur ? await db.select({ prenom: collaborateurs.prenom, nom: collaborateurs.nom }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, x.idCollabOrganisateur)) : [];
  return { rdv: x, participants: parts, creneaux, actifs: creneaux.filter((c) => c.actif), moi, estOrganisateur: x.idOrganisateur === a.idUtilisateur, organisateur: org ? `${org.prenom} ${org.nom}` : "RH" };
}

/** Choix d'un créneau par un participant (rendez-vous individuels : un créneau ne peut être pris que par une personne). */
export async function choisirCreneau(db: Db, a: Acteur, id: number, idCreneau: number | null, commentaire = "", maintenant = new Date()): Promise<Resultat> {
  const l = await lireRdv(db, a, id);
  if (!l || !l.moi) return r("Rendez-vous introuvable.");
  if (l.rdv.statut === "annule" || l.rdv.statut === "confirme") return r(l.rdv.statut === "annule" ? "Ce rendez-vous a été annulé." : "Ce rendez-vous est déjà confirmé.");
  if (l.moi.p.statut === "confirme") return r("Votre créneau est déjà confirmé.");
  const nom = await nomDe(db, a);
  if (idCreneau === null) {
    if (commentaire.trim().length < 3) return r("Indiquez vos disponibilités pour que l'organisateur puisse proposer d'autres créneaux.");
    await db.update(rdvParticipants).set({ statut: "indisponible", idCreneau: null, commentaire: commentaire.trim().slice(0, 500), repondLe: new Date() }).where(eq(rdvParticipants.id, l.moi.p.id));
  } else {
    const c = l.actifs.find((x) => x.id === idCreneau);
    if (!c) return r("Créneau indisponible.");
    if (c.debut.getTime() < maintenant.getTime()) return r("Ce créneau est passé.");
    if (l.rdv.mode === "individuel" && l.participants.some((p) => p.p.id !== l.moi!.p.id && p.p.idCreneau === idCreneau && ["choisi", "confirme"].includes(p.p.statut))) return r("Ce créneau vient d'être pris par une autre personne : choisissez-en un autre.");
    await db.update(rdvParticipants).set({ statut: "choisi", idCreneau, commentaire: commentaire.trim().slice(0, 500) || null, repondLe: new Date() }).where(eq(rdvParticipants.id, l.moi.p.id));
  }
  const parts = await db.select().from(rdvParticipants).where(eq(rdvParticipants.idRdv, id));
  const tousOntRepondu = parts.every((p) => p.statut !== "invite");
  await db.update(rendezVous).set({ statut: tousOntRepondu ? "a_valider" : "en_attente", historique: trace(l.rdv, nom, idCreneau === null ? "Aucun créneau ne convient" : "Créneau choisi", idCreneau === null ? commentaire.trim() : libelleCreneau(l.actifs.find((x) => x.id === idCreneau)!.debut, l.actifs.find((x) => x.id === idCreneau)!.fin)) }).where(eq(rendezVous.id, id));
  await notifier(db, [l.rdv.idOrganisateur], { titre: idCreneau === null ? `Rendez-vous « ${l.rdv.titre} » : aucun créneau ne convient` : `Rendez-vous « ${l.rdv.titre} » : créneau choisi`, message: `${nom}${tousOntRepondu ? " · tous les invités ont répondu, à valider" : ""}`, lien: `/rendez-vous/${id}` });
  return { ok: true };
}

/** Validation par l'organisateur. Commun : un créneau pour tous (par défaut le plus choisi). Individuel : chaque créneau choisi est confirmé. */
export async function validerRdv(db: Db, a: Acteur, id: number, idCreneau?: number): Promise<Resultat> {
  const l = await lireRdv(db, a, id);
  if (!l || !l.estOrganisateur) return r("Seul l'organisateur valide le rendez-vous.");
  if (l.rdv.statut === "annule") return r("Rendez-vous annulé.");
  const nom = await nomDe(db, a);
  if (l.rdv.mode === "collectif") {
    const votes = new Map<number, number>(); for (const p of l.participants) if (p.p.idCreneau && p.p.statut === "choisi") votes.set(p.p.idCreneau, (votes.get(p.p.idCreneau) ?? 0) + 1);
    const retenu = idCreneau ?? [...votes.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
    const c = l.actifs.find((x) => x.id === retenu);
    if (!c) return r("Choisissez le créneau à retenir.");
    await db.update(rdvParticipants).set({ statut: "confirme", idCreneau: c.id }).where(and(eq(rdvParticipants.idRdv, id), ne(rdvParticipants.statut, "indisponible")));
    await db.update(rendezVous).set({ statut: "confirme", idCreneauRetenu: c.id, historique: trace(l.rdv, nom, "Validé", libelleCreneau(c.debut, c.fin)) }).where(eq(rendezVous.id, id));
    await notifier(db, await utilisateursDeCollaborateurs(db, l.participants.filter((p) => p.p.statut !== "indisponible").map((p) => p.p.idCollaborateur)), { titre: `Rendez-vous confirmé : ${l.rdv.titre}`, message: `${libelleCreneau(c.debut, c.fin)} · ajouté à votre calendrier`, lien: `/rendez-vous/${id}` });
  } else {
    const aConfirmer = l.participants.filter((p) => p.p.statut === "choisi" && p.p.idCreneau);
    if (!aConfirmer.length) return r("Aucun créneau choisi à confirmer.");
    for (const p of aConfirmer) {
      const c = l.actifs.find((x) => x.id === p.p.idCreneau)!;
      await db.update(rdvParticipants).set({ statut: "confirme" }).where(eq(rdvParticipants.id, p.p.id));
      await notifier(db, await utilisateursDeCollaborateurs(db, [p.p.idCollaborateur]), { titre: `Rendez-vous confirmé : ${l.rdv.titre}`, message: `${libelleCreneau(c.debut, c.fin)} · ajouté à votre calendrier`, lien: `/rendez-vous/${id}` });
    }
    const restants = l.participants.filter((p) => !aConfirmer.includes(p) && p.p.statut !== "confirme").length;
    await db.update(rendezVous).set({ statut: restants ? "en_attente" : "confirme", historique: trace(l.rdv, nom, "Validé", `${aConfirmer.length} créneau(x) confirmé(s)`) }).where(eq(rendezVous.id, id));
  }
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "rdv_valide", objet: String(id), detail: {} });
  return { ok: true };
}

/** Liens joints : https uniquement, 10 au plus. */
function lireLiens(l: { libelle: string; url: string }[]): { libelle: string; url: string }[] | string {
  const out = [];
  for (const x of l.slice(0, 10)) {
    const url = x.url.trim(); if (!url) continue;
    let u: URL; try { u = new URL(url); } catch { return `Lien invalide : ${url.slice(0, 60)}`; }
    if (u.protocol !== "https:") return "Les liens doivent commencer par https://";
    out.push({ libelle: (x.libelle.trim() || u.hostname).slice(0, 100), url: u.toString().slice(0, 500) });
  }
  return out;
}
/** Pièces jointes : 5 au plus, 5 Mo chacune, PDF, images ou Word (type vérifié sur le contenu). */
function verifierFichiers(f: Fichier[]): { nomFichier: string; typeMime: string; tailleOctets: number; contenu: Buffer }[] | string {
  const l = f.filter((x) => x.contenu.length > 0);
  if (l.length > 5) return "5 pièces jointes au plus.";
  const out = [];
  for (const x of l) {
    if (x.contenu.length > TAILLE_MAX_OCTETS) return `« ${x.nom} » dépasse 5 Mo.`;
    const t = typeReel(x.contenu);
    if (!t) return `« ${x.nom} » : format non accepté (PDF, PNG, JPEG ou Word).`;
    let nom = x.nom.replace(/[\\/\r\n"]/g, "_").slice(0, 120) || "piece-jointe";
    if (!nom.toLowerCase().endsWith(`.${t.ext}`)) nom = `${nom.replace(/\.[^.]*$/, "")}.${t.ext}`;
    out.push({ nomFichier: nom, typeMime: t.mime, tailleOctets: x.contenu.length, contenu: x.contenu });
  }
  return out;
}
export async function fichiersRdv(db: Db, id: number) {
  return db.select({ id: rdvFichiers.id, nomFichier: rdvFichiers.nomFichier, tailleOctets: rdvFichiers.tailleOctets }).from(rdvFichiers).where(eq(rdvFichiers.idRdv, id)).orderBy(asc(rdvFichiers.id));
}
/** Pièce jointe lisible par l'organisateur et les participants. */
export async function lireFichierRdv(db: Db, a: Acteur, id: number, idFichier: number) {
  if (!(await lireRdv(db, a, id))) return null;
  const [f] = await db.select().from(rdvFichiers).where(and(eq(rdvFichiers.id, idFichier), eq(rdvFichiers.idRdv, id)));
  return f ?? null;
}

/** Disponibilité des invités sur des créneaux : pour chaque créneau, les invités absents ou déjà en rendez-vous confirmé. */
export async function indisponibles(db: Db, ids: number[], creneaux: { debut: Date; fin: Date }[]): Promise<number[][]> {
  if (!ids.length || !creneaux.length) return creneaux.map(() => []);
  const min = jourParis(creneaux[0].debut), max = jourParis(creneaux[creneaux.length - 1].fin);
  const abs = await db.select().from(demandesAbsence).where(and(inArray(demandesAbsence.idCollaborateur, ids), inArray(demandesAbsence.statut, ["validee", "soumise"]), lte(demandesAbsence.dateDebut, max), gte(demandesAbsence.dateFin, min)));
  const pris = await db.select({ idc: rdvParticipants.idCollaborateur, debut: rdvCreneaux.debut, fin: rdvCreneaux.fin }).from(rdvParticipants).innerJoin(rdvCreneaux, eq(rdvCreneaux.id, rdvParticipants.idCreneau))
    .innerJoin(rendezVous, eq(rendezVous.id, rdvParticipants.idRdv)).where(and(inArray(rdvParticipants.idCollaborateur, ids), eq(rdvParticipants.statut, "confirme"), ne(rendezVous.statut, "annule")));
  return creneaux.map((c) => { const j = jourParis(c.debut); return ids.filter((id) => abs.some((x) => x.idCollaborateur === id && x.dateDebut <= j && x.dateFin >= j) || pris.some((x) => x.idc === id && x.debut < c.fin && c.debut < x.fin)); });
}

const destinataires = async (db: Db, l: NonNullable<Awaited<ReturnType<typeof lireRdv>>>) => utilisateursDeCollaborateurs(db, l.participants.map((p) => p.p.idCollaborateur));

export async function modifierRdv(db: Db, a: Acteur, id: number, m: { titre?: string; modalite?: string; lieu?: string; lienVisio?: string; message?: string }): Promise<Resultat> {
  const l = await lireRdv(db, a, id);
  if (!l || !l.estOrganisateur) return r("Seul l'organisateur modifie le rendez-vous.");
  if (l.rdv.statut === "annule") return r("Rendez-vous annulé.");
  const modalite = m.modalite && m.modalite in MODALITES ? m.modalite : l.rdv.modalite;
  let lien = (m.lienVisio ?? l.rdv.lienVisio ?? "").trim() || null;
  if (modalite === "visio") { if (lien && !lienVisioValide(lien)) return r("Lien de visio non reconnu."); lien ??= lienJitsi(randomBytes(9).toString("hex")); } else lien = null;
  const lieu = m.lieu !== undefined ? m.lieu.trim() || null : l.rdv.lieu;
  if (modalite === "sur_place" && !lieu) return r("Indiquez le lieu du rendez-vous.");
  const titre = m.titre?.trim() || l.rdv.titre;
  const changes = [titre !== l.rdv.titre && "objet", modalite !== l.rdv.modalite && "modalité", lieu !== l.rdv.lieu && "lieu", lien !== l.rdv.lienVisio && "lien de visio", (m.message ?? l.rdv.message ?? "") !== (l.rdv.message ?? "") && "message"].filter(Boolean).join(", ");
  if (!changes) return r("Aucune modification.");
  const nom = await nomDe(db, a);
  await db.update(rendezVous).set({ titre: titre.slice(0, 120), modalite, lieu, lienVisio: lien, message: m.message !== undefined ? m.message.trim() || null : l.rdv.message, historique: trace(l.rdv, nom, "Modifié", changes) }).where(eq(rendezVous.id, id));
  await notifier(db, await destinataires(db, l), { titre: `Rendez-vous modifié : ${titre}`, message: `Modifications : ${changes}`, lien: `/rendez-vous/${id}` });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "rdv_modifie", objet: String(id), detail: { changes } });
  return { ok: true };
}

/** Report : les anciens créneaux sont désactivés (conservés), de nouveaux sont proposés et chacun choisit à nouveau. */
export async function reporterRdv(db: Db, a: Acteur, id: number, nouveaux: Date[], motif: string, maintenant = new Date()): Promise<Resultat> {
  const l = await lireRdv(db, a, id);
  if (!l || !l.estOrganisateur) return r("Seul l'organisateur reporte le rendez-vous.");
  if (l.rdv.statut === "annule") return r("Rendez-vous annulé.");
  const cr = [...new Map(nouveaux.map((d) => [d.getTime(), d])).values()].sort((x, y) => +x - +y);
  if (!cr.length) return r("Proposez au moins un nouveau créneau.");
  if (cr.some((d) => d.getTime() < maintenant.getTime() + 30 * 60000)) return r("Les nouveaux créneaux doivent être dans le futur.");
  if (l.rdv.mode === "individuel" && cr.length < l.participants.length) return r(`Proposez au moins un créneau par personne (${l.participants.length}).`);
  if (l.rdv.mode === "impose" && cr.length !== 1) return r("Rendez-vous imposé : choisissez un seul nouveau créneau.");
  const nom = await nomDe(db, a);
  await db.update(rdvCreneaux).set({ actif: false }).where(eq(rdvCreneaux.idRdv, id));
  const nv = await db.insert(rdvCreneaux).values(cr.map((d) => ({ idRdv: id, debut: d, fin: new Date(d.getTime() + l.rdv.dureeMin * 60000) }))).returning();
  if (l.rdv.mode === "impose") {
    await db.update(rdvParticipants).set({ statut: "confirme", idCreneau: nv[0].id }).where(eq(rdvParticipants.idRdv, id));
    await db.update(rendezVous).set({ statut: "confirme", idCreneauRetenu: nv[0].id, historique: trace(l.rdv, nom, "Reporté", `${libelleCreneau(nv[0].debut, nv[0].fin)}${motif.trim() ? ` (${motif.trim()})` : ""}`) }).where(eq(rendezVous.id, id));
    await notifier(db, await destinataires(db, l), { titre: `Rendez-vous déplacé : ${l.rdv.titre}`, message: `${motif.trim() ? `${motif.trim()} · ` : ""}nouveau créneau ${libelleCreneau(nv[0].debut, nv[0].fin)}`, lien: `/rendez-vous/${id}` });
    await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "rdv_reporte", objet: String(id), detail: { creneaux: 1 } });
    return { ok: true };
  }
  await db.update(rdvParticipants).set({ statut: "invite", idCreneau: null, repondLe: null }).where(eq(rdvParticipants.idRdv, id));
  await db.update(rendezVous).set({ statut: "en_attente", idCreneauRetenu: null, historique: trace(l.rdv, nom, "Reporté", motif.trim() || `${cr.length} nouveau(x) créneau(x)`) }).where(eq(rendezVous.id, id));
  await notifier(db, await destinataires(db, l), { titre: `Rendez-vous reporté : ${l.rdv.titre}`, message: `${motif.trim() ? `${motif.trim()} · ` : ""}choisissez un nouveau créneau.`, lien: `/rendez-vous/${id}` });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "rdv_reporte", objet: String(id), detail: { creneaux: cr.length } });
  return { ok: true };
}

export async function annulerRdv(db: Db, a: Acteur, id: number, motif: string): Promise<Resultat> {
  const l = await lireRdv(db, a, id);
  if (!l || !l.estOrganisateur) return r("Seul l'organisateur supprime le rendez-vous.");
  if (l.rdv.statut === "annule") return r("Déjà annulé.");
  if (motif.trim().length < 3) return r("Indiquez le motif de l'annulation (il est transmis aux participants).");
  const nom = await nomDe(db, a);
  await db.update(rendezVous).set({ statut: "annule", historique: trace(l.rdv, nom, "Annulé", motif.trim()) }).where(eq(rendezVous.id, id));
  await notifier(db, await destinataires(db, l), { titre: `Rendez-vous annulé : ${l.rdv.titre}`, message: motif.trim(), lien: `/rendez-vous/${id}` });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "rdv_annule", objet: String(id), detail: {} });
  return { ok: true };
}

/** Mes rendez-vous : à répondre, organisés, confirmés à venir. */
export async function mesRdv(db: Db, a: Acteur) {
  const ids = new Set<number>();
  for (const x of await db.select({ id: rendezVous.id }).from(rendezVous).where(eq(rendezVous.idOrganisateur, a.idUtilisateur))) ids.add(x.id);
  if (a.idCollaborateur !== null) for (const x of await db.select({ id: rdvParticipants.idRdv }).from(rdvParticipants).where(eq(rdvParticipants.idCollaborateur, a.idCollaborateur))) ids.add(x.id);
  const out = [];
  for (const id of ids) { const l = await lireRdv(db, a, id); if (l) out.push(l); }
  return out.sort((x, y) => +(y.rdv.creeLe) - +(x.rdv.creeLe));
}
export async function nbRdvARepondre(db: Db, a: Acteur): Promise<number> {
  if (a.idCollaborateur === null) return 0;
  const l = await db.select({ id: rdvParticipants.id }).from(rdvParticipants).innerJoin(rendezVous, eq(rendezVous.id, rdvParticipants.idRdv)).where(and(eq(rdvParticipants.idCollaborateur, a.idCollaborateur), eq(rdvParticipants.statut, "invite"), ne(rendezVous.statut, "annule")));
  return l.length;
}

/** Événements de calendrier : rendez-vous confirmés (et propositions en attente) de la personne connectée. */
export async function evenementsRdv(db: Db, a: Acteur, debut: string, fin: string): Promise<Evenement[]> {
  const out: Evenement[] = [];
  for (const l of await mesRdv(db, a)) {
    if (l.rdv.statut === "annule") continue;
    const lien = `/rendez-vous/${l.rdv.id}`, mod = MODALITES[l.rdv.modalite as keyof typeof MODALITES];
    const ajouter = (c: { debut: Date; fin: Date }, attente: boolean, qui = "") => {
      const j = jourParis(c.debut); if (j < debut || j > fin) return;
      out.push({ categorie: "rendezvous", classe: "rdv", dateDebut: j, dateFin: j, heure: heureParis(c.debut), texte: `${heureParis(c.debut)} · ${l.rdv.titre}`, detail: `${heureParis(c.debut)}-${heureParis(c.fin)} : ${l.rdv.titre} (${mod}${l.rdv.lieu ? `, ${l.rdv.lieu}` : ""})${qui}`, attente, lien });
    };
    if (l.estOrganisateur) {
      const pris = new Map<number, string[]>();
      for (const p of l.participants) if (p.p.idCreneau && ["choisi", "confirme"].includes(p.p.statut)) pris.set(p.p.idCreneau, [...(pris.get(p.p.idCreneau) ?? []), `${p.prenom} ${p.nom}`]);
      for (const c of l.actifs) { if (l.rdv.statut === "confirme" && l.rdv.mode === "collectif" && c.id !== l.rdv.idCreneauRetenu) continue; if (l.rdv.mode === "individuel" && !pris.has(c.id) && l.rdv.statut === "confirme") continue;
        ajouter(c, l.rdv.statut !== "confirme" && !(l.rdv.mode === "individuel" && l.participants.some((p) => p.p.idCreneau === c.id && p.p.statut === "confirme")), pris.has(c.id) ? ` avec ${pris.get(c.id)!.join(", ")}` : ""); }
    } else if (l.moi) {
      if (l.moi.p.statut === "confirme" && l.moi.p.idCreneau) { const c = l.creneaux.find((x) => x.id === l.moi!.p.idCreneau); if (c) ajouter(c, false, ` avec ${l.organisateur}`); }
      else if (l.moi.p.statut === "invite") { const c = l.actifs[0]; if (c) out.push({ categorie: "rendezvous", classe: "rdv", dateDebut: jourParis(c.debut) < debut ? debut : jourParis(c.debut), dateFin: jourParis(c.debut) < debut ? debut : jourParis(c.debut), texte: `À choisir · ${l.rdv.titre}`, detail: `Proposition de rendez-vous « ${l.rdv.titre} » de ${l.organisateur} : choisissez un créneau`, attente: true, lien }); }
      else if (l.moi.p.statut === "choisi" && l.moi.p.idCreneau) { const c = l.actifs.find((x) => x.id === l.moi!.p.idCreneau); if (c) ajouter(c, true, " (en attente de validation)"); }
    }
  }
  return out;
}
