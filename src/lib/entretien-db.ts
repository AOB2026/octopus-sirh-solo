import { eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, documents, entretiensRdv, journalAudit, rdvCreneaux, utilisateurs } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { lireRdv } from "./rdv-db";
import { MODALITES, libelleCreneau } from "./rdv";
import { SECTIONS, formulaireVide, mentions, preRemplir } from "./entretien";
import { genererPdfEntretien, genererWord, type Entete } from "./entretien-docs";
import { getEntreprise } from "./parametres";
import { notifier } from "./notifications-db";

/**
 * Retranscription d'entretien (lot 58). Déroulé :
 * 1. l'organisateur d'un rendez-vous confirmé propose l'enregistrement ; 2. chaque personne présente accepte ou refuse (horodaté) ;
 * 3. si tous acceptent, la captation peut démarrer (reconnaissance vocale du navigateur de l'organisateur, texte seulement) ;
 *    tout participant peut en demander l'arrêt : la captation s'interrompt, l'entretien continue ;
 * 4. fin : formulaire RH type pré-rempli (IA Claude si la clé est configurée, sinon tri local), modifiable, exportable en Word ;
 * 5. finalisation : chaque personne présente prend connaissance (horodaté) ; quand tous l'ont fait, PDF versé dans chaque dossier,
 *    transcription brute effacée.
 */
type Ent = typeof entretiensRdv.$inferSelect;
const r = (e: string) => ({ ok: false as const, erreur: e });
const maintenantIso = () => new Date().toISOString();
export const MOTEUR_TRANSCRIPTION = "la reconnaissance vocale du navigateur (Web Speech API)";

async function nomUtilisateur(db: Db, a: Acteur) {
  if (a.idCollaborateur === null) return "Administrateur RH";
  const [c] = await db.select({ p: collaborateurs.prenom, n: collaborateurs.nom }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, a.idCollaborateur));
  return c ? `${c.p} ${c.n}` : "Administrateur RH";
}

/** Contexte : rendez-vous lisible par l'acteur + entretien éventuel. */
export async function lireEntretien(db: Db, a: Acteur, idRdv: number) {
  const l = await lireRdv(db, a, idRdv);
  if (!l) return null;
  const [e] = await db.select().from(entretiensRdv).where(eq(entretiensRdv.idRdv, idRdv));
  const presents = e ? e.participants : [];
  const estPresent = l.estOrganisateur || presents.some((p) => p.idUtilisateur === a.idUtilisateur);
  if (e && !estPresent) return null;
  const attendus = e ? [{ idUtilisateur: e.idOrganisateur, nom: "" }, ...e.participants.filter((p) => p.idUtilisateur !== null).map((p) => ({ idUtilisateur: p.idUtilisateur!, nom: p.nom }))] : [];
  const tousConsentent = !!e && attendus.every((x) => e.consentements.some((c) => c.idUtilisateur === x.idUtilisateur && c.decision === "accepte"));
  const refus = !!e && e.consentements.some((c) => c.decision === "refuse");
  const arretActif = !!e && e.demandesArret.some((d) => !d.levee);
  const monConsentement = e?.consentements.find((c) => c.idUtilisateur === a.idUtilisateur) ?? null;
  const maPrise = e?.prisesConnaissance.find((p) => p.idUtilisateur === a.idUtilisateur) ?? null;
  return { ...l, entretien: e ?? null, tousConsentent, refus, arretActif, monConsentement, maPrise, attendus };
}
type Ctx = NonNullable<Awaited<ReturnType<typeof lireEntretien>>>;

/** Personnes présentes : participants confirmés (rendez-vous commun : tous ceux du créneau retenu). */
async function presentsDuRdv(db: Db, l: Ctx) {
  const confirmes = l.participants.filter((p) => p.p.statut === "confirme");
  const out = [];
  for (const p of confirmes) {
    const [u] = await db.select({ id: utilisateurs.id }).from(utilisateurs).where(eq(utilisateurs.idCollaborateur, p.p.idCollaborateur));
    out.push({ idCollaborateur: p.p.idCollaborateur, nom: `${p.prenom} ${p.nom}`, idUtilisateur: u?.id ?? null });
  }
  return out;
}
const idsAutres = (e: Ent, sauf: number) => [e.idOrganisateur, ...e.participants.map((p) => p.idUtilisateur).filter((x): x is number => x !== null)].filter((x) => x !== sauf);

export async function proposerEnregistrement(db: Db, a: Acteur, idRdv: number): Promise<Resultat> {
  const l = await lireEntretien(db, a, idRdv);
  if (!l || !l.estOrganisateur) return r("Seul l'organisateur propose l'enregistrement.");
  if (l.rdv.statut !== "confirme") return r("Le rendez-vous doit être confirmé.");
  if (l.entretien) return r("L'enregistrement a déjà été proposé.");
  const presents = await presentsDuRdv(db, l);
  if (!presents.length) return r("Aucun participant confirmé.");
  if (l.rdv.mode === "individuel" && presents.length > 1) return r("Rendez-vous individuels : l'enregistrement concerne un seul entretien. Créez un rendez-vous par personne pour enregistrer chaque entretien.");
  const nom = await nomUtilisateur(db, a);
  const [e] = await db.insert(entretiensRdv).values({ idRdv, idOrganisateur: a.idUtilisateur, participants: presents, consentements: [{ idUtilisateur: a.idUtilisateur, nom, decision: "accepte", le: maintenantIso() }], formulaire: formulaireVide() }).returning();
  await notifier(db, idsAutres(e, a.idUtilisateur), { titre: `Enregistrement de l'entretien « ${l.rdv.titre} »`, message: `${nom} demande votre accord pour transcrire l'entretien. Vous pouvez refuser : l'entretien aura lieu sans captation.`, lien: `/rendez-vous/${idRdv}/entretien` });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "entretien_enregistrement_propose", objet: String(idRdv), detail: { presents: presents.length } });
  return { ok: true };
}

export async function consentir(db: Db, a: Acteur, idRdv: number, decision: "accepte" | "refuse"): Promise<Resultat> {
  const l = await lireEntretien(db, a, idRdv);
  const e = l?.entretien;
  if (!l || !e) return r("Aucun enregistrement proposé.");
  if (!l.attendus.some((x) => x.idUtilisateur === a.idUtilisateur)) return r("Vous ne participez pas à cet entretien.");
  if (e.captation !== "non_demarree" && decision === "accepte") return r("La captation a déjà commencé.");
  if (e.statut !== "preparation" && e.statut !== "en_cours") return r("L'entretien est terminé.");
  const nom = await nomUtilisateur(db, a);
  const consentements = [...e.consentements.filter((c) => c.idUtilisateur !== a.idUtilisateur), { idUtilisateur: a.idUtilisateur, nom, decision, le: maintenantIso() }];
  // Un refus (ou retrait) pendant la captation l'arrête aussitôt.
  const arret = decision === "refuse" && e.captation === "en_cours";
  await db.update(entretiensRdv).set({ consentements, ...(arret ? { captation: "suspendue", segments: fermerSegment(e.segments, `retrait du consentement de ${nom}`) } : {}) }).where(eq(entretiensRdv.id, e.id));
  await notifier(db, idsAutres(e, a.idUtilisateur), { titre: `Entretien « ${l.rdv.titre} » : ${decision === "accepte" ? "enregistrement accepté" : "enregistrement refusé"}`, message: nom, lien: `/rendez-vous/${idRdv}/entretien` });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: decision === "accepte" ? "entretien_consentement" : "entretien_refus", objet: String(idRdv), detail: {} });
  return { ok: true };
}

const fermerSegment = (s: Ent["segments"], motif?: string) => s.map((x, i) => (i === s.length - 1 && !x.fin ? { ...x, fin: maintenantIso(), ...(motif ? { motif } : {}) } : x));

/** Démarrer / reprendre la captation (organisateur) : tous doivent avoir accepté, aucune demande d'arrêt active. */
export async function demarrerCaptation(db: Db, a: Acteur, idRdv: number): Promise<Resultat> {
  const l = await lireEntretien(db, a, idRdv); const e = l?.entretien;
  if (!l || !e || !l.estOrganisateur) return r("Réservé à l'organisateur.");
  if (!l.tousConsentent) return r("Tous les participants doivent avoir accepté l'enregistrement.");
  if (l.arretActif) return r("Un participant a demandé l'arrêt de la captation : elle ne peut reprendre que s'il lève sa demande.");
  if (e.captation === "en_cours") return { ok: true };
  if (e.statut !== "preparation" && e.statut !== "en_cours") return r("L'entretien est terminé.");
  await db.update(entretiensRdv).set({ captation: "en_cours", statut: "en_cours", segments: [...e.segments, { debut: maintenantIso() }] }).where(eq(entretiensRdv.id, e.id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "entretien_captation", objet: String(idRdv), detail: { etat: "demarree" } });
  return { ok: true };
}

export async function suspendreCaptation(db: Db, a: Acteur, idRdv: number, motif = "pause de l'organisateur"): Promise<Resultat> {
  const l = await lireEntretien(db, a, idRdv); const e = l?.entretien;
  if (!l || !e || !l.estOrganisateur) return r("Réservé à l'organisateur.");
  if (e.captation !== "en_cours") return { ok: true };
  await db.update(entretiensRdv).set({ captation: "suspendue", segments: fermerSegment(e.segments, motif) }).where(eq(entretiensRdv.id, e.id));
  return { ok: true };
}

/** Ajout de texte transcrit (organisateur). Refusé si la captation n'est pas en cours : rien n'est capté après une demande d'arrêt. */
export async function ajouterTranscription(db: Db, a: Acteur, idRdv: number, texte: string): Promise<Resultat<{ captation: string }>> {
  const l = await lireEntretien(db, a, idRdv); const e = l?.entretien;
  if (!l || !e || !l.estOrganisateur) return r("Réservé à l'organisateur.");
  if (e.captation !== "en_cours") return r("La captation est arrêtée.");
  const t = texte.trim().slice(0, 5000);
  if (!t) return { ok: true, captation: e.captation };
  await db.update(entretiensRdv).set({ transcription: `${e.transcription ? `${e.transcription}\n` : ""}${t}`.slice(-200000) }).where(eq(entretiensRdv.id, e.id));
  return { ok: true, captation: e.captation };
}

/** Demande d'arrêt par un participant (ou l'organisateur) : effet immédiat, l'entretien continue. */
export async function demanderArret(db: Db, a: Acteur, idRdv: number): Promise<Resultat> {
  const l = await lireEntretien(db, a, idRdv); const e = l?.entretien;
  if (!l || !e) return r("Entretien introuvable.");
  if (!l.attendus.some((x) => x.idUtilisateur === a.idUtilisateur)) return r("Vous ne participez pas à cet entretien.");
  if (l.arretActif && e.demandesArret.some((d) => !d.levee && d.idUtilisateur === a.idUtilisateur)) return { ok: true };
  const nom = await nomUtilisateur(db, a);
  await db.update(entretiensRdv).set({ demandesArret: [...e.demandesArret, { idUtilisateur: a.idUtilisateur, nom, le: maintenantIso() }], ...(e.captation === "en_cours" ? { captation: "suspendue", segments: fermerSegment(e.segments, `à la demande de ${nom}`) } : {}) }).where(eq(entretiensRdv.id, e.id));
  await notifier(db, idsAutres(e, a.idUtilisateur), { titre: `Entretien « ${l.rdv.titre} » : arrêt de la captation`, message: `${nom} a demandé l'arrêt de l'enregistrement. L'entretien se poursuit sans captation.`, lien: `/rendez-vous/${idRdv}/entretien` });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "entretien_arret_demande", objet: String(idRdv), detail: {} });
  return { ok: true };
}

export async function leverArret(db: Db, a: Acteur, idRdv: number): Promise<Resultat> {
  const l = await lireEntretien(db, a, idRdv); const e = l?.entretien;
  if (!l || !e) return r("Entretien introuvable.");
  if (!e.demandesArret.some((d) => !d.levee && d.idUtilisateur === a.idUtilisateur)) return r("Vous n'avez pas de demande d'arrêt en cours.");
  await db.update(entretiensRdv).set({ demandesArret: e.demandesArret.map((d) => (!d.levee && d.idUtilisateur === a.idUtilisateur ? { ...d, levee: maintenantIso() } : d)) }).where(eq(entretiensRdv.id, e.id));
  await notifier(db, [e.idOrganisateur].filter((x) => x !== a.idUtilisateur), { titre: `Entretien « ${l.rdv.titre} » : la captation peut reprendre`, message: `${await nomUtilisateur(db, a)} a levé sa demande d'arrêt.`, lien: `/rendez-vous/${idRdv}/entretien` });
  return { ok: true };
}

/** Mise en forme par Claude (API Anthropic) si ANTHROPIC_API_KEY est définie ; sinon null (le tri local prend le relais). */
async function formulaireParClaude(transcription: string, contexte: string): Promise<Record<string, string> | null> {
  const cle = process.env.ANTHROPIC_API_KEY;
  if (!cle || !transcription.trim()) return null;
  const consigne = `Tu es assistant RH. À partir de la transcription brute d'un entretien (${contexte}), rédige un compte-rendu factuel, neutre et professionnel en français, sans inventer d'information ni porter de jugement sur la personne. Réponds UNIQUEMENT par un objet JSON dont les clés sont : ${SECTIONS.map((s) => `"${s.cle}" (${s.titre})`).join(", ")}. Chaque valeur est un texte court, une idée par ligne commençant par "- ". Laisse "" si rien n'a été dit sur le sujet.`;
  try {
    const rep = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: AbortSignal.timeout(45000),
      headers: { "content-type": "application/json", "x-api-key": cle, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5", max_tokens: 2000, system: consigne, messages: [{ role: "user", content: `Transcription :\n${transcription.slice(-60000)}` }] }),
    });
    if (!rep.ok) return null;
    const j = (await rep.json()) as { content?: { type: string; text?: string }[] };
    const texte = j.content?.find((c) => c.type === "text")?.text ?? "";
    const brut = JSON.parse(texte.slice(texte.indexOf("{"), texte.lastIndexOf("}") + 1)) as Record<string, unknown>;
    const f = formulaireVide();
    for (const s of SECTIONS) if (typeof brut[s.cle] === "string") f[s.cle] = (brut[s.cle] as string).slice(0, 4000);
    return f;
  } catch { return null; }
}

/** Fin de l'entretien (organisateur) : captation close, formulaire pré-rempli. */
export async function terminerEntretien(db: Db, a: Acteur, idRdv: number): Promise<Resultat<{ redaction: string }>> {
  const l = await lireEntretien(db, a, idRdv); const e = l?.entretien;
  if (!l || !e || !l.estOrganisateur) return r("Réservé à l'organisateur.");
  if (e.statut !== "preparation" && e.statut !== "en_cours") return r("L'entretien est déjà terminé.");
  const segments = fermerSegment(e.segments);
  const t = e.transcription ?? "";
  let formulaire = formulaireVide(), redaction = "manuelle";
  if (t.trim()) {
    const ia = await formulaireParClaude(t, `${l.rdv.titre}, ${l.participants.length} participant(s)`);
    if (ia) { formulaire = ia; redaction = "ia_claude"; } else { formulaire = preRemplir(t); redaction = "pre_remplissage_local"; }
  }
  await db.update(entretiensRdv).set({ captation: e.segments.length ? "terminee" : e.captation, segments, statut: "redaction", formulaire, redaction }).where(eq(entretiensRdv.id, e.id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "entretien_termine", objet: String(idRdv), detail: { redaction } });
  return { ok: true, redaction };
}

export async function enregistrerFormulaire(db: Db, a: Acteur, idRdv: number, f: Record<string, string>): Promise<Resultat> {
  const l = await lireEntretien(db, a, idRdv); const e = l?.entretien;
  if (!l || !e || !l.estOrganisateur) return r("Réservé à l'organisateur.");
  if (e.statut !== "redaction") return r("Le compte-rendu n'est plus modifiable.");
  const nf = formulaireVide(); for (const s of SECTIONS) nf[s.cle] = (f[s.cle] ?? "").slice(0, 8000);
  await db.update(entretiensRdv).set({ formulaire: nf }).where(eq(entretiensRdv.id, e.id));
  return { ok: true };
}

async function entete(db: Db, l: Ctx): Promise<Entete> {
  const ent = await getEntreprise(db);
  const [c] = l.rdv.idCreneauRetenu ? await db.select().from(rdvCreneaux).where(eq(rdvCreneaux.id, l.rdv.idCreneauRetenu)) : [];
  return { entreprise: ent.nom, titre: l.rdv.titre, date: c ? libelleCreneau(c.debut, c.fin) : l.rdv.creeLe.toLocaleDateString("fr-FR"), modalite: MODALITES[l.rdv.modalite as keyof typeof MODALITES] ?? l.rdv.modalite, organisateur: l.organisateur, participants: (l.entretien?.participants ?? []).map((p) => p.nom) };
}
const mentionsDe = (e: Ent) => mentions({ consentements: e.consentements, segments: e.segments, demandesArret: e.demandesArret, redaction: e.redaction, prises: e.prisesConnaissance, moteur: MOTEUR_TRANSCRIPTION });

/** Export Word modifiable (organisateur pendant la rédaction ; tous les présents ensuite). */
export async function exporterWord(db: Db, a: Acteur, idRdv: number): Promise<{ nom: string; contenu: Buffer } | null> {
  const l = await lireEntretien(db, a, idRdv); const e = l?.entretien;
  if (!l || !e || (!l.estOrganisateur && e.statut !== "clos")) return null;
  return { nom: `compte-rendu-entretien-${idRdv}.docx`, contenu: await genererWord(await entete(db, l), e.formulaire ?? formulaireVide(), mentionsDe(e)) };
}

/** Finalisation : compte-rendu figé, chaque personne présente est invitée à en prendre connaissance. */
export async function finaliserEntretien(db: Db, a: Acteur, idRdv: number): Promise<Resultat> {
  const l = await lireEntretien(db, a, idRdv); const e = l?.entretien;
  if (!l || !e || !l.estOrganisateur) return r("Réservé à l'organisateur.");
  if (e.statut !== "redaction") return r("Terminez d'abord l'entretien.");
  const f = e.formulaire ?? {};
  if (!SECTIONS.some((s) => (f[s.cle] ?? "").trim())) return r("Le compte-rendu est vide.");
  const nom = await nomUtilisateur(db, a);
  await db.update(entretiensRdv).set({ statut: "a_lire", finaliseLe: new Date(), prisesConnaissance: [{ idUtilisateur: a.idUtilisateur, nom, le: maintenantIso() }] }).where(eq(entretiensRdv.id, e.id));
  await notifier(db, idsAutres(e, a.idUtilisateur), { titre: `Compte-rendu d'entretien à lire : ${l.rdv.titre}`, message: "Merci d'en prendre connaissance ; votre lecture est horodatée.", lien: `/rendez-vous/${idRdv}/entretien` });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "entretien_finalise", objet: String(idRdv), detail: {} });
  await cloreSiComplet(db, idRdv);
  return { ok: true };
}

export async function prendreConnaissance(db: Db, a: Acteur, idRdv: number, commentaire = ""): Promise<Resultat> {
  const l = await lireEntretien(db, a, idRdv); const e = l?.entretien;
  if (!l || !e) return r("Entretien introuvable.");
  if (e.statut !== "a_lire") return r(e.statut === "clos" ? "Compte-rendu déjà clos." : "Le compte-rendu n'est pas encore finalisé.");
  if (!l.attendus.some((x) => x.idUtilisateur === a.idUtilisateur)) return r("Vous n'étiez pas présent.");
  if (l.maPrise) return r("Vous en avez déjà pris connaissance.");
  const nom = await nomUtilisateur(db, a);
  const c = commentaire.trim().slice(0, 2000);
  const formulaire = { ...(e.formulaire ?? formulaireVide()) };
  if (c) formulaire.commentaires = `${formulaire.commentaires ? `${formulaire.commentaires}\n` : ""}- ${nom} : ${c}`;
  await db.update(entretiensRdv).set({ formulaire, prisesConnaissance: [...e.prisesConnaissance, { idUtilisateur: a.idUtilisateur, nom, le: maintenantIso() }] }).where(eq(entretiensRdv.id, e.id));
  await notifier(db, [e.idOrganisateur], { titre: `Compte-rendu « ${l.rdv.titre} » : lu`, message: `${nom}${c ? " (avec un commentaire)" : ""}`, lien: `/rendez-vous/${idRdv}/entretien` });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "entretien_lu", objet: String(idRdv), detail: { commentaire: !!c } });
  await cloreSiComplet(db, idRdv);
  return { ok: true };
}

/** Quand toutes les personnes présentes ont pris connaissance : PDF dans chaque dossier, transcription brute effacée. */
async function cloreSiComplet(db: Db, idRdv: number) {
  const [e] = await db.select().from(entretiensRdv).where(eq(entretiensRdv.idRdv, idRdv));
  if (!e || e.statut !== "a_lire") return;
  const attendus = [e.idOrganisateur, ...e.participants.map((p) => p.idUtilisateur).filter((x): x is number => x !== null)];
  if (!attendus.every((id) => e.prisesConnaissance.some((p) => p.idUtilisateur === id))) return;
  const [org] = await db.select({ role: utilisateurs.role, idCollaborateur: utilisateurs.idCollaborateur }).from(utilisateurs).where(eq(utilisateurs.id, e.idOrganisateur));
  const l = await lireEntretien(db, { idUtilisateur: e.idOrganisateur, idCollaborateur: org?.idCollaborateur ?? null, role: (org?.role ?? "RH_ADMIN") as Acteur["role"] }, idRdv);
  if (!l) return;
  const pdf = Buffer.from(await genererPdfEntretien(await entete(db, l), e.formulaire ?? formulaireVide(), mentionsDe(e)));
  const docs: Record<string, number> = {};
  const dossiers = [...new Set([...e.participants.map((p) => p.idCollaborateur), ...(org?.idCollaborateur ? [org.idCollaborateur] : [])])];
  for (const idc of dossiers) {
    const [d] = await db.insert(documents).values({ idCollaborateur: idc, categorie: "Entretien", nomFichier: `compte-rendu-entretien-${idRdv}.pdf`, typeMime: "application/pdf", tailleOctets: pdf.length, contenu: pdf, dateDocument: new Date().toISOString().slice(0, 10), genere: true, idDeposant: e.idOrganisateur }).returning({ id: documents.id });
    docs[String(idc)] = d.id;
  }
  await db.update(entretiensRdv).set({ statut: "clos", closLe: new Date(), documents: docs, transcription: null, transcriptionInfo: e.transcription ? `${e.transcription.length} caractères transcrits, effacés à la clôture` : null }).where(eq(entretiensRdv.id, e.id));
  await notifier(db, attendus, { titre: `Compte-rendu d'entretien clos : ${l.rdv.titre}`, message: "Le PDF est disponible dans votre dossier (documents).", lien: `/rendez-vous/${idRdv}/entretien` });
  await db.insert(journalAudit).values({ idUtilisateur: e.idOrganisateur, action: "entretien_clos", objet: String(idRdv), detail: { dossiers: dossiers.length } });
}

/** PDF du compte-rendu clos, pour une personne présente. */
export async function pdfEntretien(db: Db, a: Acteur, idRdv: number): Promise<{ nom: string; contenu: Buffer } | null> {
  const l = await lireEntretien(db, a, idRdv); const e = l?.entretien;
  if (!l || !e || e.statut !== "clos") return null;
  const idDoc = e.documents[String(a.idCollaborateur ?? "")] ?? Object.values(e.documents)[0];
  if (!idDoc) return null;
  const [d] = await db.select().from(documents).where(eq(documents.id, idDoc));
  return d ? { nom: d.nomFichier, contenu: Buffer.from(d.contenu) } : null;
}
export { mentionsDe };
