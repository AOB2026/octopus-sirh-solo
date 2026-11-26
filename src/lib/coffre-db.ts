import { ajouterLogo } from "./logo-pdf";
import { randomBytes } from "node:crypto";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Db } from "@/db/connect";
import { coffreComptes, coffreDocuments, collaborateurs, documents, infosPersonnelles, journalAudit, paieBulletins, visitesMedicales } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { hasherMotDePasse, verifierMotDePasse } from "./password";

/**
 * Coffre-fort numérique (lot 52) : service SÉPARÉ du SIRH (simulation d'un prestataire externe). Le salarié l'active depuis le portail ;
 * un lien d'invitation est envoyé à son e-mail PERSONNEL ; il choisit son mot de passe. Les documents (bulletins, contrats, visites)
 * y sont COPIÉS : ils restent accessibles après le départ, même si le compte SIRH est désactivé.
 */
export const CATEGORIES_COFFRE = { bulletin: "Bulletins de paie", contrat: "Contrats et avenants", visite: "Suivi médical", attestation: "Attestations", autre: "Autres documents" } as const;

export async function compteDe(db: Db, idCollaborateur: number) {
  const [c] = await db.select().from(coffreComptes).where(eq(coffreComptes.idCollaborateur, idCollaborateur));
  return c ?? null;
}

/** Activation depuis le portail : e-mail personnel obligatoire (infos personnelles), invitation valable 7 jours. */
export async function activerCoffre(db: Db, a: Acteur, emailPerso?: string): Promise<Resultat<{ lien: string; email: string }>> {
  if (a.idCollaborateur === null) return { ok: false, erreur: "Compte sans dossier salarié." };
  const [ip] = await db.select().from(infosPersonnelles).where(eq(infosPersonnelles.idCollaborateur, a.idCollaborateur));
  const email = (emailPerso ?? ip?.emailPerso ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, erreur: "Indiquez votre e-mail personnel : il servira d'identifiant, y compris après votre départ." };
  if (email.endsWith("@entreprise.fr")) return { ok: false, erreur: "Utilisez une adresse personnelle, pas votre adresse professionnelle." };
  const [pris] = await db.select().from(coffreComptes).where(eq(coffreComptes.email, email));
  if (pris && pris.idCollaborateur !== a.idCollaborateur) return { ok: false, erreur: "Cette adresse est déjà utilisée par un autre coffre-fort." };
  const jeton = randomBytes(24).toString("hex"), expire = new Date(Date.now() + 7 * 86400000);
  const existant = await compteDe(db, a.idCollaborateur);
  if (existant?.motDePasseHash) return { ok: false, erreur: "Votre coffre-fort est déjà activé." };
  if (existant) await db.update(coffreComptes).set({ email, jetonInvitation: jeton, jetonExpire: expire }).where(eq(coffreComptes.id, existant.id));
  else await db.insert(coffreComptes).values({ idCollaborateur: a.idCollaborateur, email, jetonInvitation: jeton, jetonExpire: expire });
  if (!ip?.emailPerso) await db.insert(infosPersonnelles).values({ idCollaborateur: a.idCollaborateur, emailPerso: email }).onConflictDoUpdate({ target: infosPersonnelles.idCollaborateur, set: { emailPerso: email } });
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "coffre_invitation", objet: String(a.idCollaborateur), detail: {} });
  return { ok: true, lien: `/coffre/activer/${jeton}`, email };
}

/**
 * Accès direct au coffre depuis le SIRH (lot 74) : le salarié déjà connecté au portail ouvre son coffre sans nouvelle saisie.
 * Le compte est créé au premier accès (identifiant : e-mail personnel s'il est libre, sinon identifiant technique) et alimenté.
 * L'activation par e-mail personnel et mot de passe reste nécessaire pour y accéder après le départ.
 */
export async function ouvrirCoffreDirect(db: Db, a: Acteur): Promise<Resultat<{ idCompte: number; cree: boolean; deposes: number }>> {
  if (a.idCollaborateur === null) return { ok: false, erreur: "Compte sans dossier salarié : pas de coffre-fort." };
  let compte = await compteDe(db, a.idCollaborateur), cree = false;
  if (compte && !compte.actif) return { ok: false, erreur: "Coffre-fort désactivé." };
  if (!compte) {
    const [ip] = await db.select().from(infosPersonnelles).where(eq(infosPersonnelles.idCollaborateur, a.idCollaborateur));
    const perso = (ip?.emailPerso ?? "").trim().toLowerCase();
    const [pris] = perso ? await db.select().from(coffreComptes).where(eq(coffreComptes.email, perso)) : [];
    const email = perso && !pris && !perso.endsWith("@entreprise.fr") ? perso : `salarie-${a.idCollaborateur}@coffre.nereis.fr`;
    [compte] = await db.insert(coffreComptes).values({ idCollaborateur: a.idCollaborateur, email }).onConflictDoNothing().returning();
    compte = compte ?? (await compteDe(db, a.idCollaborateur));
    if (!compte) return { ok: false, erreur: "Coffre-fort indisponible." };
    cree = true;
  }
  const deposes = await synchroniserCoffre(db, a.idCollaborateur);
  await db.update(coffreComptes).set({ dernierAcces: new Date() }).where(eq(coffreComptes.id, compte.id));
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "coffre_acces_direct", objet: String(a.idCollaborateur), detail: { cree, deposes } });
  return { ok: true, idCompte: compte.id, cree, deposes };
}

export const COMPTES_DEMO_COFFRE = ["m.durand@entreprise.fr", "a.francois@entreprise.fr", "j.noel@entreprise.fr", "c.fontaine@entreprise.fr"];
/** Profils de démonstration (RH, manager, salariés) : coffre déjà ouvert et alimenté. Une seule fois, tracé au journal. */
export async function preparerCoffresDemo(db: Db, emails: string[] = COMPTES_DEMO_COFFRE): Promise<number> {
  const [fait] = await db.select({ id: journalAudit.id }).from(journalAudit).where(eq(journalAudit.action, "coffres_demo")).limit(1);
  if (fait) return 0;
  const { utilisateurs } = await import("@/db/schema");
  const { inArray } = await import("drizzle-orm");
  const us = await db.select().from(utilisateurs).where(inArray(utilisateurs.email, emails));
  let n = 0;
  for (const u of us) {
    if (u.idCollaborateur === null) continue;
    const r = await ouvrirCoffreDirect(db, { idUtilisateur: u.id, idCollaborateur: u.idCollaborateur, role: u.role as Acteur["role"] });
    if (r.ok) n++;
  }
  await db.insert(journalAudit).values({ idUtilisateur: null, action: "coffres_demo", objet: String(n), detail: { emails } });
  return n;
}

export async function compteParInvitation(db: Db, jeton: string) {
  if (!/^[a-f0-9]{48}$/.test(jeton)) return null;
  const [c] = await db.select().from(coffreComptes).where(eq(coffreComptes.jetonInvitation, jeton));
  return c && c.jetonExpire && c.jetonExpire > new Date() ? c : null;
}

export function controlerMotDePasseCoffre(mdp: string, email: string): string | null {
  if (mdp.length < 12) return "12 caractères au minimum.";
  if (!/[a-z]/i.test(mdp) || !/\d/.test(mdp)) return "Mélangez lettres et chiffres.";
  if (mdp.toLowerCase().includes(email.split("@")[0].toLowerCase())) return "Le mot de passe ne doit pas contenir votre identifiant.";
  return null;
}

export async function definirMotDePasse(db: Db, jeton: string, mdp: string, confirmation: string): Promise<Resultat<{ idCompte: number }>> {
  const c = await compteParInvitation(db, jeton);
  if (!c) return { ok: false, erreur: "Lien d'activation invalide ou expiré : relancez l'activation depuis le portail RH." };
  if (mdp !== confirmation) return { ok: false, erreur: "La confirmation ne correspond pas." };
  const err = controlerMotDePasseCoffre(mdp, c.email); if (err) return { ok: false, erreur: err };
  await db.update(coffreComptes).set({ motDePasseHash: await hasherMotDePasse(mdp), jetonInvitation: null, jetonExpire: null }).where(eq(coffreComptes.id, c.id));
  await db.insert(journalAudit).values({ idUtilisateur: null, action: "coffre_active", objet: String(c.idCollaborateur), detail: {} });
  await synchroniserCoffre(db, c.idCollaborateur);
  return { ok: true, idCompte: c.id };
}

export async function connexionCoffre(db: Db, email: string, mdp: string): Promise<Resultat<{ idCompte: number }>> {
  const [c] = await db.select().from(coffreComptes).where(eq(coffreComptes.email, email.trim().toLowerCase()));
  const ok = c?.motDePasseHash ? await verifierMotDePasse(mdp, c.motDePasseHash) : (await hasherMotDePasse("x"), false);
  if (!c || !ok || !c.actif) return { ok: false, erreur: "Identifiants incorrects." };
  await db.update(coffreComptes).set({ dernierAcces: new Date() }).where(eq(coffreComptes.id, c.id));
  return { ok: true, idCompte: c.id };
}

async function pdfVisites(nom: string, visites: { dateVisite: string; type: string }[]): Promise<Buffer> {
  const pdf = await PDFDocument.create(); const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold);
  const p = pdf.addPage([595.28, 841.89]); let y = 770;
  const s = (t: string) => t.replace(/[^\x20-\x7e¡-ÿ]/g, "?");
  p.drawText(s("Suivi individuel de l'état de santé - historique des visites"), { x: 60, y, size: 14, font: G, color: rgb(0.1, 0.2, 0.45) }); y -= 24;
  p.drawText(s(nom), { x: 60, y, size: 11, font: N }); y -= 30;
  for (const v of visites) { p.drawText(s(`${v.dateVisite.split("-").reverse().join("/")}  -  visite ${v.type}`), { x: 70, y, size: 11, font: N }); y -= 18; }
  p.drawText(s("Document de synthèse (dates et types de visite uniquement, sans information médicale)."), { x: 60, y: 60, size: 8, font: N, color: rgb(0.4, 0.4, 0.4) });
  await ajouterLogo(pdf);
  return Buffer.from(await pdf.save());
}

/** Dépôt (copie) des documents du salarié dans son coffre : bulletins, contrats et avenants, attestations, synthèse des visites. Sans doublon. */
export async function synchroniserCoffre(db: Db, idCollaborateur: number): Promise<number> {
  const compte = await compteDe(db, idCollaborateur);
  if (!compte || !compte.actif) return 0; // compte activé par mot de passe ou ouvert en accès direct depuis le SIRH (lot 74)
  const deja = new Set((await db.select({ s: coffreDocuments.source }).from(coffreDocuments).where(eq(coffreDocuments.idCompte, compte.id))).map((x) => x.s));
  const idsBulletins = new Set((await db.select({ d: paieBulletins.idDocument }).from(paieBulletins).where(and(eq(paieBulletins.idCollaborateur, idCollaborateur), isNotNull(paieBulletins.idDocument)))).map((x) => x.d!));
  const docs = await db.select().from(documents).where(eq(documents.idCollaborateur, idCollaborateur));
  let n = 0;
  for (const d of docs) {
    const categorie = idsBulletins.has(d.id) ? "bulletin" : ["Contrat", "Avenant"].includes(d.categorie) ? "contrat" : d.categorie === "Attestation" || d.categorie === "Charte" ? "attestation" : d.categorie === "Entretien" ? "autre" : null;
    if (!categorie || deja.has(`document:${d.id}`)) continue;
    await db.insert(coffreDocuments).values({ idCompte: compte.id, source: `document:${d.id}`, categorie, titre: d.nomFichier.replace(/\.[a-z]+$/i, "").replace(/[-_]/g, " "), nomFichier: d.nomFichier, typeMime: d.typeMime, contenu: d.contenu, dateDocument: d.dateDocument ?? d.creeLe.toISOString().slice(0, 10) }).onConflictDoNothing();
    n++;
  }
  // Bulletins expliqués (lot 74) : bulletin au format clarifié + page « Comprendre mon bulletin », pour chaque bulletin du moteur complet
  const bs = await db.select({ id: paieBulletins.id, idDocument: paieBulletins.idDocument, moteur: paieBulletins.moteur }).from(paieBulletins).where(eq(paieBulletins.idCollaborateur, idCollaborateur));
  for (const b of bs) {
    if (b.moteur !== "complet" || deja.has(`bulletin-explique:${b.id}`)) continue;
    try {
      const { bulletinExplique } = await import("./bulletin-explique-db");
      const x = await bulletinExplique(db, b.id);
      if (!x) continue;
      await db.insert(coffreDocuments).values({ idCompte: compte.id, source: `bulletin-explique:${b.id}`, categorie: "bulletin", titre: x.titre, nomFichier: x.nomFichier, typeMime: "application/pdf", contenu: Buffer.from(x.pdf), dateDocument: x.date }).onConflictDoNothing();
      n++;
    } catch { /* un bulletin illisible n'empêche pas le dépôt des autres */ }
  }
  const v = await db.select().from(visitesMedicales).where(eq(visitesMedicales.idCollaborateur, idCollaborateur)).orderBy(desc(visitesMedicales.dateVisite));
  if (v.length && !deja.has(`visites:${v[0].dateVisite}`)) {
    const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, idCollaborateur));
    const contenu = await pdfVisites(`${c.prenom} ${c.nom}`, v);
    await db.insert(coffreDocuments).values({ idCompte: compte.id, source: `visites:${v[0].dateVisite}`, categorie: "visite", titre: `Suivi des visites médicales au ${v[0].dateVisite.split("-").reverse().join("/")}`, nomFichier: `visites-${v[0].dateVisite}.pdf`, typeMime: "application/pdf", contenu, dateDocument: v[0].dateVisite }).onConflictDoNothing();
    n++;
  }
  return n;
}

/** Dépôt groupé par la RH (par exemple après la paie du mois) pour tous les coffres activés. */
export async function synchroniserTous(db: Db, a: Acteur): Promise<Resultat<{ deposes: number; coffres: number }>> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH." };
  const l = await db.select().from(coffreComptes).where(eq(coffreComptes.actif, true));
  let n = 0; for (const c of l) n += await synchroniserCoffre(db, c.idCollaborateur);
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "coffre_depot_groupe", objet: String(l.length), detail: { deposes: n } });
  return { ok: true, deposes: n, coffres: l.length };
}

export async function documentsCoffre(db: Db, idCompte: number) {
  return db.select({ id: coffreDocuments.id, categorie: coffreDocuments.categorie, titre: coffreDocuments.titre, nomFichier: coffreDocuments.nomFichier, dateDocument: coffreDocuments.dateDocument, deposeLe: coffreDocuments.deposeLe })
    .from(coffreDocuments).where(eq(coffreDocuments.idCompte, idCompte)).orderBy(desc(coffreDocuments.dateDocument));
}
export async function documentCoffre(db: Db, idCompte: number, id: number) {
  const [d] = await db.select().from(coffreDocuments).where(and(eq(coffreDocuments.id, id), eq(coffreDocuments.idCompte, idCompte)));
  return d ?? null;
}
export async function statsCoffre(db: Db) {
  const l = await db.select().from(coffreComptes);
  return { actives: l.filter((x) => x.motDePasseHash).length, invitations: l.filter((x) => !x.motDePasseHash).length };
}
