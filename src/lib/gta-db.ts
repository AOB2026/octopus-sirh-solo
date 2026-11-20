import { and, eq, gte, inArray, lte, sql, desc, ne, avg, type SQL } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, demandesAbsence, documents, mouvementsSolde, journalAudit } from "@/db/schema";
import { lireDate } from "./import-csv";
import { notifier, utilisateursDeCollaborateurs, utilisateursRH } from "./notifications-db";
import { SOUS_TYPES_ABSENCE, libelleAbsence, TYPES_ABSENCE, TYPES_AVEC_SOLDE, chevauche, compterJoursOuvres, ajouterJours, frDate, joursOuvresDansBornes, moisDe, semaineDe, type TypeAbsence } from "./gta";
import { TAILLE_MAX_OCTETS, typeReel } from "./adp-db";

export type Resultat<T = object> = ({ ok: true } & T) | { ok: false; erreur: string };
const echec = (erreur: string): { ok: false; erreur: string } => ({ ok: false, erreur });
const num = (v: unknown) => Number(v);

export type Acteur = { idUtilisateur: number; idCollaborateur: number | null; role: "RH_ADMIN" | "MANAGER" | "COLLABORATEUR" };

/** Jours déjà demandés (en attente) pour un type de solde : ils réduisent le solde disponible. */
export async function joursEnAttente(db: Db, idCollaborateur: number, type: "CP" | "RTT"): Promise<number> {
  const [r] = await db.select({ s: sql<string>`coalesce(sum(${demandesAbsence.jours}), 0)` }).from(demandesAbsence)
    .where(and(eq(demandesAbsence.idCollaborateur, idCollaborateur), eq(demandesAbsence.type, type), eq(demandesAbsence.statut, "soumise")));
  return num(r.s);
}

export async function soumettreDemande(db: Db, d: {
  idCollaborateur: number; type: string; dateDebut: string; dateFin: string; commentaire?: string; idUtilisateur?: number; saisiePar?: number;
  sousType?: string; justificatif?: { nom: string; contenu: Buffer } | null;
}): Promise<Resultat<{ id: number; jours: number }>> {
  if (!(TYPES_ABSENCE as readonly string[]).includes(d.type)) return echec("Type d'absence inconnu.");
  const sousTypes = SOUS_TYPES_ABSENCE[d.type];
  const sousType = sousTypes ? (d.sousType ?? "").trim() : "";
  if (sousTypes && !sousTypes.includes(sousType)) return echec(`Précisez le motif (${d.type}).`);
  let justif: { nomFichier: string; typeMime: string; contenu: Buffer } | null = null;
  if (d.justificatif && d.justificatif.contenu.length) {
    if (d.justificatif.contenu.length > TAILLE_MAX_OCTETS) return echec("La pièce justificative dépasse 5 Mo.");
    const t = typeReel(d.justificatif.contenu);
    if (!t) return echec("Pièce justificative : PDF, PNG, JPEG ou Word (.docx) uniquement.");
    const base = d.justificatif.nom.replace(/[\\/\r\n"]/g, "_").replace(/\.[^.]*$/, "").slice(0, 100) || "justificatif";
    justif = { nomFichier: `${base}.${t.ext}`, typeMime: t.mime, contenu: d.justificatif.contenu };
  }
  const debut = lireDate(d.dateDebut), fin = lireDate(d.dateFin);
  if (!debut || !fin) return echec("Les dates saisies ne sont pas valides.");
  if (fin < debut) return echec("La date de fin doit être postérieure ou égale à la date de début.");
  if (ajouterJours(debut, 366) < fin) return echec("La période ne peut pas dépasser un an.");
  const jours = compterJoursOuvres(debut, fin);
  if (jours === 0) return echec("La période ne contient aucun jour ouvré (week-ends et jours fériés exclus).");

  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, d.idCollaborateur));
  if (!c) return echec("Collaborateur introuvable.");
  if (c.statut !== "en_poste") return echec("Ce collaborateur n'est plus en poste.");
  const type = d.type as TypeAbsence;
  if (c.typeContrat === "Freelance" && TYPES_AVEC_SOLDE.includes(type)) return echec(`Un freelance n'a pas de solde de ${type}.`);

  const existantes = await db.select().from(demandesAbsence).where(and(
    eq(demandesAbsence.idCollaborateur, d.idCollaborateur), inArray(demandesAbsence.statut, ["soumise", "validee"]),
    lte(demandesAbsence.dateDebut, fin), gte(demandesAbsence.dateFin, debut)));
  const conflit = existantes.find((e) => chevauche(debut, fin, e.dateDebut, e.dateFin));
  if (conflit) return echec(`Cette période chevauche une demande existante (${conflit.type} du ${frDate(conflit.dateDebut)} au ${frDate(conflit.dateFin)}).`);

  if (type === "CP" || type === "RTT") {
    const solde = num(type === "CP" ? c.soldeCp : c.soldeRtt);
    const attente = await joursEnAttente(db, d.idCollaborateur, type);
    const dispo = solde - attente;
    if (jours > dispo) return echec(`Solde insuffisant : ${dispo} j de ${type} disponible${dispo > 1 ? "s" : ""} (solde ${solde} j, dont ${attente} j déjà demandés en attente), ${jours} j demandés.`);
  }

  let idJustificatif: number | null = null;
  if (justif) {
    const [doc] = await db.insert(documents).values({ idCollaborateur: d.idCollaborateur, categorie: type === "Maladie" ? "Justificatif médical" : "Justificatif d'absence", nomFichier: justif.nomFichier, typeMime: justif.typeMime,
      tailleOctets: justif.contenu.length, contenu: justif.contenu, dateDocument: debut, idDeposant: d.idUtilisateur ?? null }).returning({ id: documents.id });
    idJustificatif = doc.id;
  }
  const [cree] = await db.insert(demandesAbsence).values({
    idCollaborateur: d.idCollaborateur, type, dateDebut: debut, dateFin: fin, jours: String(jours),
    commentaire: d.commentaire?.trim() || null, saisiePar: d.saisiePar ?? null, sousType: sousType || null, idJustificatif,
  }).returning({ id: demandesAbsence.id });
  await db.insert(journalAudit).values({ idUtilisateur: d.idUtilisateur ?? null, action: "absence_soumise", objet: String(cree.id), detail: { type, debut, fin, jours }, parSubstitutionDe: d.saisiePar ? d.idCollaborateur : null });
  // Notification : le manager (ou, à défaut, les RH) voit apparaître la demande à traiter ; le collaborateur est prévenu d'une saisie par substitution.
  const [qui] = await db.select({ prenom: collaborateurs.prenom, nom: collaborateurs.nom, idManager: collaborateurs.idManager }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, d.idCollaborateur));
  if (qui) {
    const destinataires = qui.idManager !== null ? await utilisateursDeCollaborateurs(db, [qui.idManager]) : await utilisateursRH(db);
    await notifier(db, destinataires, { titre: `Demande d'absence à traiter : ${qui.prenom} ${qui.nom}`, message: `${type === "Maladie" ? "Absence" : libelleAbsence(type, sousType)} du ${frDate(debut)} au ${frDate(fin)} (${jours} j ouvré${jours > 1 ? "s" : ""})${justif ? " · justificatif joint" : ""}`, lien: "/equipe" });
    if (d.saisiePar) await notifier(db, await utilisateursDeCollaborateurs(db, [d.idCollaborateur]), { titre: "Une absence a été saisie pour vous par les RH", message: `${type} du ${frDate(debut)} au ${frDate(fin)}`, lien: "/absences" });
  }
  return { ok: true, id: cree.id, jours };
}

export async function annulerDemande(db: Db, idDemande: number, idCollaborateur: number, idUtilisateur?: number): Promise<Resultat> {
  const r = await db.update(demandesAbsence).set({ statut: "annulee" })
    .where(and(eq(demandesAbsence.id, idDemande), eq(demandesAbsence.idCollaborateur, idCollaborateur), eq(demandesAbsence.statut, "soumise")))
    .returning({ id: demandesAbsence.id });
  if (r.length === 0) return echec("Seule une demande en attente, et la vôtre, peut être annulée.");
  await db.insert(journalAudit).values({ idUtilisateur: idUtilisateur ?? null, action: "absence_annulee", objet: String(idDemande) });
  return { ok: true };
}

class ErreurMetier extends Error {}

/** Valide ou refuse une demande. Contrôle les droits, puis met à jour la demande et le solde dans une même transaction. */
export async function deciderDemande(db: Db, idDemande: number, acteur: Acteur, decision: "validee" | "refusee", motif?: string): Promise<Resultat> {
  const [d] = await db.select({ dem: demandesAbsence, idManager: collaborateurs.idManager })
    .from(demandesAbsence).innerJoin(collaborateurs, eq(demandesAbsence.idCollaborateur, collaborateurs.idCollaborateur))
    .where(eq(demandesAbsence.id, idDemande));
  if (!d) return echec("Demande introuvable.");
  if (acteur.idCollaborateur !== null && acteur.idCollaborateur === d.dem.idCollaborateur) return echec("Vous ne pouvez pas décider de votre propre demande.");
  // Principe des quatre yeux : la personne qui a saisi la demande par substitution ne peut pas la valider elle-même.
  if (d.dem.saisiePar !== null && d.dem.saisiePar === acteur.idUtilisateur) return echec("Vous avez saisi cette demande à la place du collaborateur : un autre responsable doit la traiter.");
  const estSonManager = acteur.role !== "COLLABORATEUR" && acteur.idCollaborateur !== null && d.idManager === acteur.idCollaborateur;
  if (acteur.role !== "RH_ADMIN" && !estSonManager) return echec("Vous n'avez pas le droit de traiter cette demande.");
  const motifNet = motif?.trim() ?? "";
  if (decision === "refusee" && motifNet.length < 3) return echec("Un motif est obligatoire pour refuser une demande.");

  try {
    await db.transaction(async (tx) => {
      const maj = await tx.update(demandesAbsence)
        .set({ statut: decision, idDecideur: acteur.idUtilisateur, motifDecision: motifNet || null, decideLe: sql`now()` })
        .where(and(eq(demandesAbsence.id, idDemande), eq(demandesAbsence.statut, "soumise")))
        .returning({ id: demandesAbsence.id });
      if (maj.length === 0) throw new ErreurMetier("Cette demande a déjà été traitée.");
      if (decision === "validee" && (d.dem.type === "CP" || d.dem.type === "RTT")) {
        const jours = num(d.dem.jours);
        const col = d.dem.type === "CP" ? collaborateurs.soldeCp : collaborateurs.soldeRtt;
        const debite = await tx.update(collaborateurs)
          .set(d.dem.type === "CP" ? { soldeCp: sql`${collaborateurs.soldeCp} - ${jours}` } : { soldeRtt: sql`${collaborateurs.soldeRtt} - ${jours}` })
          .where(and(eq(collaborateurs.idCollaborateur, d.dem.idCollaborateur), gte(col, String(jours))))
          .returning({ id: collaborateurs.idCollaborateur });
        if (debite.length === 0) throw new ErreurMetier(`Solde de ${d.dem.type} insuffisant au moment de la validation.`);
        await tx.insert(mouvementsSolde).values({
          idCollaborateur: d.dem.idCollaborateur, typeSolde: d.dem.type, jours: String(-jours),
          motif: `Absence validée du ${frDate(d.dem.dateDebut)} au ${frDate(d.dem.dateFin)}`, idDemande,
        });
      }
      await tx.insert(journalAudit).values({ idUtilisateur: acteur.idUtilisateur, action: decision === "validee" ? "absence_validee" : "absence_refusee", objet: String(idDemande), detail: { motif: motifNet || null } });
    });
  } catch (e) {
    if (e instanceof ErreurMetier) return echec(e.message);
    throw e;
  }
  await notifier(db, await utilisateursDeCollaborateurs(db, [d.dem.idCollaborateur]), {
    titre: decision === "validee" ? "Votre demande d'absence a été validée" : "Votre demande d'absence a été refusée",
    message: `${d.dem.type} du ${frDate(d.dem.dateDebut)} au ${frDate(d.dem.dateFin)}${decision === "refusee" ? ` — motif : ${motifNet}` : ""}`, lien: "/absences",
  });
  return { ok: true };
}

/** Historique des absences d'un collaborateur sur les 12 derniers mois (jusqu'à la date de référence). */
export async function historique12Mois(db: Db, idCollaborateur: number, dateRef: string) {
  const depuis = ajouterJours(dateRef, -365);
  return db.select().from(demandesAbsence)
    .where(and(eq(demandesAbsence.idCollaborateur, idCollaborateur), gte(demandesAbsence.dateFin, depuis)))
    .orderBy(desc(demandesAbsence.dateDebut));
}

/** Données du tableau de bord manager. `portee` limite aux collaborateurs concernés (équipe, ou entreprise entière). */
export async function tableauDeBord(db: Db, portee: SQL | undefined, dateRef: string, exclureIdCollab: number | null) {
  const filtreCollab = and(portee, ne(collaborateurs.statut, "sorti"), exclureIdCollab !== null ? ne(collaborateurs.idCollaborateur, exclureIdCollab) : undefined);
  const equipe = await db.select({
    id: collaborateurs.idCollaborateur, nom: collaborateurs.nom, prenom: collaborateurs.prenom,
    service: collaborateurs.codeService, contrat: collaborateurs.typeContrat,
  }).from(collaborateurs).where(filtreCollab);
  const ids = equipe.map((e) => e.id);
  const parId = new Map(equipe.map((e) => [e.id, e]));
  if (ids.length === 0) return { equipe, enAttente: [], absentsSemaine: [], joursMois: [], soldeMoyenCp: null, soldeMoyenRtt: null, semaine: semaineDe(dateRef), mois: moisDe(dateRef) };

  const semaine = semaineDe(dateRef), mois = moisDe(dateRef);
  const enAttente = (await db.select().from(demandesAbsence)
    .where(and(inArray(demandesAbsence.idCollaborateur, ids), eq(demandesAbsence.statut, "soumise")))
    .orderBy(demandesAbsence.dateDebut)).map((d) => ({ ...d, personne: parId.get(d.idCollaborateur)! }));

  const validees = await db.select().from(demandesAbsence)
    .where(and(inArray(demandesAbsence.idCollaborateur, ids), eq(demandesAbsence.statut, "validee"), lte(demandesAbsence.dateDebut, mois.fin > semaine.fin ? mois.fin : semaine.fin), gte(demandesAbsence.dateFin, mois.debut < semaine.debut ? mois.debut : semaine.debut)));

  const absentsSemaine = validees
    .filter((d) => joursOuvresDansBornes(d.dateDebut, d.dateFin, semaine.debut, semaine.fin) > 0)
    .map((d) => ({ ...d, personne: parId.get(d.idCollaborateur)! }));

  const cumul = new Map<number, number>();
  for (const d of validees) {
    const n = joursOuvresDansBornes(d.dateDebut, d.dateFin, mois.debut, mois.fin);
    if (n > 0) cumul.set(d.idCollaborateur, (cumul.get(d.idCollaborateur) ?? 0) + n);
  }
  const joursMois = [...cumul.entries()].map(([id, jours]) => ({ personne: parId.get(id)!, jours })).sort((a, b) => b.jours - a.jours);

  const [m] = await db.select({ cp: avg(collaborateurs.soldeCp), rtt: avg(collaborateurs.soldeRtt) }).from(collaborateurs)
    .where(and(filtreCollab, ne(collaborateurs.typeContrat, "Freelance")));
  return {
    equipe, enAttente, absentsSemaine, joursMois, semaine, mois,
    soldeMoyenCp: m.cp === null ? null : num(m.cp), soldeMoyenRtt: m.rtt === null ? null : num(m.rtt),
  };
}

/** L'administrateur RH saisit une demande à la place d'un collaborateur (« réalisé par substitution »). Tracé dans la demande et le journal d'audit. */
export async function soumettreParSubstitution(db: Db, a: Acteur, d: { idCollaborateur: number; type: string; dateDebut: string; dateFin: string; commentaire?: string; sousType?: string; justificatif?: { nom: string; contenu: Buffer } | null }): Promise<Resultat<{ id: number; jours: number }>> {
  if (a.role !== "RH_ADMIN") return echec("Seuls les RH peuvent saisir une demande pour un collaborateur.");
  if (a.idCollaborateur === d.idCollaborateur) return echec("Pour vos propres absences, utilisez « Mes absences ».");
  return soumettreDemande(db, { ...d, idUtilisateur: a.idUtilisateur, saisiePar: a.idUtilisateur });
}

/* ───────────── Lot 60 : liste filtrable des demandes (Absences de l'entreprise / de mon équipe) ───────────── */
export type FiltresDemandes = { q?: string; service?: string; statut?: string; type?: string; envoiDu?: string; envoiAu?: string; du?: string; au?: string; tri?: string; sens?: string; page?: number };
export const TRIS_DEMANDES = { envoi: "Date d'envoi", collaborateur: "Collaborateur", service: "Service", debut: "Début de l'absence" } as const;
export async function listerDemandes(db: Db, portee: SQL | undefined, f: FiltresDemandes, parPage = 15) {
  const equipe = await db.select({ id: collaborateurs.idCollaborateur, nom: collaborateurs.nom, prenom: collaborateurs.prenom, service: collaborateurs.codeService }).from(collaborateurs).where(portee);
  const parId = new Map(equipe.map((e) => [e.id, e]));
  if (!equipe.length) return { lignes: [], total: 0, pages: 1, page: 1, services: [] as string[] };
  const d = lireDate(f.du ?? ""), a = lireDate(f.au ?? ""), ed = lireDate(f.envoiDu ?? ""), ea = lireDate(f.envoiAu ?? "");
  const brut = await db.select().from(demandesAbsence).where(and(inArray(demandesAbsence.idCollaborateur, equipe.map((e) => e.id)),
    f.statut ? eq(demandesAbsence.statut, f.statut) : undefined, f.type ? eq(demandesAbsence.type, f.type) : undefined,
    a ? lte(demandesAbsence.dateDebut, a) : undefined, d ? gte(demandesAbsence.dateFin, d) : undefined,
    ed ? sql`${demandesAbsence.creeLe} >= ${`${ed}T00:00:00+01:00`}` : undefined, ea ? sql`${demandesAbsence.creeLe} < ${`${ajouterJours(ea, 1)}T00:00:00+01:00`}` : undefined));
  const q = (f.q ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  let lignes = brut.map((x) => ({ ...x, personne: parId.get(x.idCollaborateur)! }))
    .filter((x) => (!f.service || x.personne.service === f.service) && (!q || `${x.personne.prenom} ${x.personne.nom}`.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().includes(q)));
  const s = f.sens === "asc" ? 1 : -1;
  const cle = (x: (typeof lignes)[number]) => f.tri === "collaborateur" ? `${x.personne.nom} ${x.personne.prenom}` : f.tri === "service" ? `${x.personne.service} ${x.personne.nom}` : f.tri === "debut" ? x.dateDebut : x.creeLe.toISOString();
  lignes = lignes.sort((x, y) => cle(x).localeCompare(cle(y), "fr") * s);
  const pages = Math.max(1, Math.ceil(lignes.length / parPage)), page = Math.min(Math.max(1, f.page ?? 1), pages);
  return { lignes: lignes.slice((page - 1) * parPage, page * parPage), total: lignes.length, pages, page, services: [...new Set(equipe.map((e) => e.service))].sort() };
}
