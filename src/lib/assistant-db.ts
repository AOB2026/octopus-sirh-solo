import { and, desc, eq, gte, inArray } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, demandesAbsence, entretiensPerf, campagnes, formationInscriptions, formationSessions, formations, journalAudit, mouvementsSolde, paieBulletins, paieDossiers, paiePeriodes, visitesMedicales } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { ajouterJours, ancienneteEnMois, frDate } from "./gta";
import { finPeriodeEssai } from "./alertes";
import { libelleMois } from "./paie";
import { etatVisite, type TypeVisite } from "./visites";
import { AVERTISSEMENT, SUGGESTIONS, chercherConnaissance, detecterIntention, normaliser, type Intention, type Source } from "./assistant";

const GENERIQUES = new Set<Intention>(["salaire", "classification", "temps_travail", "heures_sup", "periode_essai", "visite_medicale", "mutuelle", "contrat", "formation", "entretien", "acquisition_cp", "minimum", "solde_rtt", "solde_cp"]);
import { creerDemandeAdmin } from "./demandes-admin-db";

/**
 * Assistant RH (lot 42) : réponses personnalisées. RÈGLE DE CONFIDENTIALITÉ : l'assistant ne lit QUE les données du salarié connecté,
 * quel que soit son rôle (un manager ou la RH obtient sa propre situation, jamais celle d'un autre). Les questions ne sont pas
 * conservées ; seul le type de question est journalisé (statistiques d'usage, sans contenu).
 */
export type Reponse = { texte: string[]; liens: { libelle: string; href: string }[]; sources: Source[]; suggestions: string[]; intention: Intention | "connaissance" | "inconnu"; avertissement: string | null; proposerRh: boolean };
const j = (x: unknown) => Number(x ?? 0).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
const eu = (x: unknown) => Number(x ?? 0).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const pluriel = (n: number, s: string) => `${j(n)} ${s}${Math.abs(n) > 1 ? "s" : ""}`;
const duree = (mois: number) => { const a = Math.floor(mois / 12), m = mois % 12; return [a ? pluriel(a, "an") : "", m ? `${m} mois` : ""].filter(Boolean).join(" et ") || "moins d'un mois"; };

export async function repondre(db: Db, a: Acteur, question: string, ref: string): Promise<Reponse> {
  const q = question.trim().slice(0, 500);
  const base: Reponse = { texte: [], liens: [], sources: [], suggestions: [], intention: "inconnu", avertissement: null, proposerRh: false };
  if (!q) return { ...base, texte: ["Posez-moi une question sur votre situation (congés, RTT, contrat, paie, horaires…) ou sur la convention collective."], suggestions: SUGGESTIONS.slice(0, 6) };
  const conn = chercherConnaissance(q);
  // Question générale (« la pause est-elle payée ? ») : sans marque personnelle, une intention ambiguë cède la place à la base de connaissances.
  const personnelle = /\b(mon|ma|mes|me|je|j|moi|suis|ai|m)\b/.test(normaliser(q));
  const detectee = detecterIntention(q);
  const intention = detectee && GENERIQUES.has(detectee) && !personnelle && conn.length ? null : detectee;
  const r = intention ? await personnel(db, a, intention, ref) : null;
  let out: Reponse;
  if (r) {
    out = { ...base, ...r, intention: intention! };
    // complément général pertinent (par exemple droits à congés après un solde)
    const c = conn.find((k) => !(r.sources ?? []).some((s) => k.sources.some((x) => x.url === s.url)));
    if (c && ["solde_cp", "solde_rtt", "heures_sup", "periode_essai", "visite_medicale", "mutuelle", "temps_travail", "classification", "minimum"].includes(intention!)) {
      out.texte = [...out.texte, `Bon à savoir (${c.titre.toLowerCase()}) : ${c.reponse[0]}`]; out.sources = [...out.sources, ...c.sources]; out.avertissement = AVERTISSEMENT;
    }
  } else if (conn.length) {
    out = { ...base, intention: "connaissance", texte: conn[0].reponse.slice(), sources: conn[0].sources.slice(), avertissement: AVERTISSEMENT, proposerRh: true,
      suggestions: conn.slice(1).map((k) => k.titre).concat(SUGGESTIONS.slice(0, 2)) };
  } else {
    out = { ...base, texte: ["Je n'ai pas trouvé de réponse fiable à cette question. Reformulez-la avec d'autres mots, ou transmettez-la à la RH : elle vous répondra dans vos démarches."], proposerRh: true, suggestions: SUGGESTIONS.slice(0, 6) };
  }
  if (!out.suggestions.length) out.suggestions = SUGGESTIONS.filter((s) => detecterIntention(s) !== intention).slice(0, 3);
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "assistant_question", objet: "assistant", detail: { intention: out.intention } });
  return out;
}

async function personnel(db: Db, a: Acteur, i: Intention, ref: string): Promise<Partial<Reponse> | null> {
  const R = (texte: string[], liens: Reponse["liens"] = [], sources: Source[] = [], extra: Partial<Reponse> = {}) => ({ texte, liens, sources, ...extra });
  switch (i) {
    case "bonjour": return R(["Bonjour ! Je suis l'assistant RH. Je réponds sur votre situation (congés, RTT, contrat, paie, horaires, heures supplémentaires, visites, formations) et sur la convention collective IDCC 2216."], [], [], { suggestions: SUGGESTIONS.slice(0, 6) });
    case "merci": return R(["Avec plaisir. Autre chose ?"], [], [], { suggestions: SUGGESTIONS.slice(0, 4) });
    case "aide": return R(["Exemples de questions : « Combien de congés me reste-t-il ? », « Quel est mon contrat ? », « Quels sont mes horaires cette semaine ? », « Combien de jours pour un mariage ? ». Je ne réponds que sur votre propre situation."], [], [], { suggestions: SUGGESTIONS });
    case "donnees_autrui": return R(["Je ne donne que des informations vous concernant : les données des autres salariés sont confidentielles. Un manager retrouve celles de son équipe dans les écrans prévus à cet effet."]);
    case "contact_rh": return R(["Vous pouvez transmettre votre question à la RH avec le bouton ci-dessous : elle arrive dans « Mes démarches RH » et vous recevrez la réponse dans le portail."], [{ libelle: "Mes démarches RH", href: "/demandes" }], [], { proposerRh: true });
    case "poser_conge": return R(["Pour poser des congés ou des RTT : menu « Mes absences », bouton de nouvelle demande. Choisissez le type, les dates et ajoutez un commentaire si besoin ; votre manager est notifié et valide ou refuse. Le solde est vérifié et déduit à la validation."], [{ libelle: "Faire une demande d'absence", href: "/absences" }]);
    case "attestation": return R(["Les attestations de travail et de salaire se demandent dans « Mes démarches RH » : elles sont générées automatiquement en PDF."], [{ libelle: "Demander une attestation", href: "/demandes" }]);
  }
  if (a.idCollaborateur === null) return R(["Votre compte n'est rattaché à aucun dossier salarié : je ne peux pas répondre sur une situation personnelle."]);
  const id = a.idCollaborateur;
  const [c] = await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, id));
  if (!c) return null;
  const abs = async (types: string[]) => db.select().from(demandesAbsence).where(and(eq(demandesAbsence.idCollaborateur, id), inArray(demandesAbsence.type, types), inArray(demandesAbsence.statut, ["soumise", "validee"]), gte(demandesAbsence.dateFin, ref))).orderBy(demandesAbsence.dateDebut);
  switch (i) {
    case "solde_cp": case "solde_rtt": {
      const t = i === "solde_cp" ? "CP" : "RTT", solde = Number(i === "solde_cp" ? c.soldeCp : c.soldeRtt);
      const avenir = await abs([t]), attente = avenir.filter((x) => x.statut === "soumise"), planif = avenir.filter((x) => x.statut === "validee");
      const mouv = await db.select().from(mouvementsSolde).where(and(eq(mouvementsSolde.idCollaborateur, id), eq(mouvementsSolde.typeSolde, t))).orderBy(desc(mouvementsSolde.id)).limit(3);
      const lib = i === "solde_cp" ? "congés payés" : "RTT";
      const texte = [`Il vous reste **${pluriel(solde, "jour")}** de ${lib}.`];
      if (planif.length) texte.push(`Déjà validés et à venir (déjà déduits) : ${planif.map((x) => `du ${frDate(x.dateDebut)} au ${frDate(x.dateFin)} (${j(x.jours)} j)`).join(", ")}.`);
      if (attente.length) texte.push(`En attente de validation : ${attente.map((x) => `du ${frDate(x.dateDebut)} au ${frDate(x.dateFin)} (${j(x.jours)} j)`).join(", ")} ; ils seront déduits à la validation, soit ${pluriel(solde - attente.reduce((s, x) => s + Number(x.jours), 0), "jour")} ensuite.`);
      if (mouv.length) texte.push(`Derniers mouvements : ${mouv.map((m) => `${Number(m.jours) > 0 ? "+" : ""}${j(m.jours)} j (${m.motif})`).join(" ; ")}.`);
      return R(texte, [{ libelle: "Mes absences", href: "/absences" }, { libelle: "Mes compteurs", href: "/gta/compteurs" }]);
    }
    case "acquisition_cp": return R(["Dans le SIRH, vous acquérez 2,08 jours ouvrés de congés payés par mois de paie (soit 25 jours ouvrés par an, l'équivalent des 30 jours ouvrables légaux), crédités à la validation de chaque bulletin ; pendant un arrêt maladie, l'acquisition est réduite dans les limites prévues par la loi.", `Votre solde actuel : ${pluriel(Number(c.soldeCp), "jour")}.`], [{ libelle: "Mes compteurs", href: "/gta/compteurs" }]);
    case "demandes_absence": {
      const l = await db.select().from(demandesAbsence).where(eq(demandesAbsence.idCollaborateur, id)).orderBy(desc(demandesAbsence.id)).limit(5);
      if (!l.length) return R(["Vous n'avez aucune demande d'absence."], [{ libelle: "Faire une demande", href: "/absences" }]);
      const st: Record<string, string> = { soumise: "en attente", validee: "validée", refusee: "refusée", annulee: "annulée" };
      return R([`Vos dernières demandes : ${l.map((x) => `${x.type} du ${frDate(x.dateDebut)} au ${frDate(x.dateFin)} (${j(x.jours)} j) : ${st[x.statut] ?? x.statut}`).join(" ; ")}.`], [{ libelle: "Mes absences", href: "/absences" }]);
    }
    case "contrat": case "anciennete": case "periode_essai": case "temps_travail": case "classification": {
      const mois = ancienneteEnMois(c.dateEmbauche, ref), essai = finPeriodeEssai(c);
      const tps = Math.round(Number(c.tauxTempsTravail) * 100);
      const texte = i === "anciennete" ? [`Vous êtes entré(e) dans l'entreprise le ${frDate(c.dateEmbauche)} : **${duree(mois)}** d'ancienneté.`]
        : i === "periode_essai" ? [essai ? (essai >= ref ? `Votre période d'essai se termine le **${frDate(essai)}** (calcul théorique d'après votre contrat ${c.typeContrat} et votre classification ; le contrat signé fait foi).` : `Votre période d'essai est terminée depuis le ${frDate(essai)} (calcul théorique).`) : "Votre type de contrat ne comporte pas de période d'essai calculable dans le SIRH."]
        : i === "temps_travail" ? [`Vous travaillez à **${tps} %** (${j(35 * Number(c.tauxTempsTravail))} h par semaine en référence 35 h).`]
        : i === "classification" ? [`Vous occupez le poste **${c.intitulePoste}** (service ${c.codeService}), classification **${c.niveauClassification}**.`]
        : [`Vous êtes en **${c.typeContrat}** depuis le ${frDate(c.dateEmbauche)}${c.dateFinContrat ? `, jusqu'au **${frDate(c.dateFinContrat)}**` : ""}, à ${tps} %, au poste de ${c.intitulePoste} (service ${c.codeService}, classification ${c.niveauClassification}).`, `Ancienneté : ${duree(mois)}.`];
      return R(texte, [{ libelle: "Ma fiche", href: `/collaborateurs/${id}` }]);
    }
    case "salaire": return R([`Votre salaire de base contractuel est de **${eu(c.salaireBrutMensuel)} brut** par mois (équivalent temps plein), à ${Math.round(Number(c.tauxTempsTravail) * 100)} %.`, "Le détail (net, cotisations, primes) figure sur vos bulletins de paie."], [{ libelle: "Ma fiche", href: `/collaborateurs/${id}` }]);
    case "bulletin": {
      const [b] = await db.select({ b: paieBulletins, an: paiePeriodes.annee, mo: paiePeriodes.mois }).from(paieBulletins).innerJoin(paiePeriodes, eq(paiePeriodes.id, paieBulletins.idPeriode))
        .where(and(eq(paieBulletins.idCollaborateur, id), eq(paiePeriodes.statut, "validee"))).orderBy(desc(paiePeriodes.annee), desc(paiePeriodes.mois)).limit(1);
      if (!b) return R(["Aucun bulletin validé n'est encore disponible dans le portail."]);
      return R([`Votre dernier bulletin est celui de **${libelleMois(b.an, b.mo)}** : brut ${eu(b.b.brutTotal)}, **net à payer ${eu(b.b.netAPayer)}**.`, "Vous pouvez le télécharger depuis votre fiche (onglet paie)."], [{ libelle: "Mes bulletins", href: `/collaborateurs/${id}` }]);
    }
    case "manager": {
      if (!c.idManager) return R(["Aucun manager n'est renseigné dans votre dossier."]);
      const [m] = await db.select({ nom: collaborateurs.nom, prenom: collaborateurs.prenom, poste: collaborateurs.intitulePoste, email: collaborateurs.email }).from(collaborateurs).where(eq(collaborateurs.idCollaborateur, c.idManager));
      return R([m ? `Votre manager est **${m.prenom} ${m.nom}** (${m.poste}), joignable à ${m.email}.` : "Votre manager n'a pas été trouvé."], [{ libelle: "Organigramme", href: "/organigramme" }]);
    }
    case "horaires": case "heures_sup": {
      const { calculerTemps } = await import("./gta-temps-db");
      const { lundi, hm } = await import("./gta-temps");
      if (i === "horaires") {
        const l0 = lundi(ref), d = (await calculerTemps(db, [id], l0, ajouterJours(l0, 6), ref)).get(id);
        if (!d) return null;
        const J = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
        return R([`Vos horaires de la semaine du ${frDate(l0)}${d.cycle ? ` (cycle ${d.cycle})` : ""} : ${d.jours.map((x) => `${J[x.jour]} ${frDate(x.date).slice(0, 5)} ${x.absence ? x.absence.type : x.plage ? `${x.plage.debut}-${x.plage.fin}` : "repos"}`).join(" ; ")}.`, `Durée prévue : ${hm(d.jours.reduce((s, x) => s + x.theorique, 0))}.`], [{ libelle: "Ma journée détaillée", href: "/gta/journee" }, { libelle: "Mon cycle horaire", href: "/cycles" }]);
      }
      const debut = `${ref.slice(0, 7)}-01`, d = (await calculerTemps(db, [id], debut, ajouterJours(ref, -1) < debut ? debut : ajouterJours(ref, -1), ref)).get(id);
      if (!d) return null;
      const sem = d.semaines.filter((s) => s.fin.slice(0, 7) === ref.slice(0, 7)), hs = sem.reduce((s, w) => s + w.hs25 + w.hs50, 0), hc = sem.reduce((s, w) => s + w.hc10 + w.hc25, 0);
      const partiel = Number(c.tauxTempsTravail) < 1;
      return R([partiel ? `Ce mois-ci (semaines terminées), vous avez **${hm(hc)}** d'heures complémentaires calculées par la GTA.` : `Ce mois-ci (semaines terminées), vous avez **${hm(hs)}** d'heures supplémentaires calculées par la GTA (25 % : ${hm(sem.reduce((s, w) => s + w.hs25, 0))}, 50 % : ${hm(sem.reduce((s, w) => s + w.hs50, 0))}).`, "Elles sont payées après validation par votre manager et clôture de la période GTA."], [{ libelle: "Mes compteurs", href: "/gta/compteurs" }]);
    }
    case "visite_medicale": {
      const [v] = await db.select().from(visitesMedicales).where(eq(visitesMedicales.idCollaborateur, id)).orderBy(desc(visitesMedicales.dateVisite)).limit(1);
      const e = etatVisite(v ? { date: v.dateVisite, type: v.type as TypeVisite } : null, ref);
      return R([v ? `Votre dernière visite médicale (${v.type}) date du ${frDate(v.dateVisite)} ; la prochaine est prévue au plus tard le **${frDate(e.echeance)}**.` : "Aucune visite médicale n'est enregistrée dans votre dossier : la RH vous convoquera."]);
    }
    case "formation": {
      const l = await db.select({ i: formationInscriptions, t: formations.intitule, d: formationSessions.dateDebut }).from(formationInscriptions).innerJoin(formationSessions, eq(formationSessions.id, formationInscriptions.idSession)).innerJoin(formations, eq(formations.id, formationSessions.idFormation)).where(eq(formationInscriptions.idCollaborateur, id)).orderBy(desc(formationSessions.dateDebut)).limit(5);
      const st: Record<string, string> = { en_attente_manager: "en attente du manager", en_attente_rh: "en attente de la RH", confirmee: "confirmée", refusee: "refusée", annulee: "annulée" };
      return R([l.length ? `Vos inscriptions : ${l.map((x) => `${x.t} le ${frDate(x.d)} (${st[x.i.statut] ?? x.i.statut})`).join(" ; ")}.` : "Vous n'avez aucune inscription à une formation.", "Le catalogue est consultable dans le menu Formation."], [{ libelle: "Catalogue des formations", href: "/formation" }]);
    }
    case "entretien": {
      const [e] = await db.select({ e: entretiensPerf, nom: campagnes.intitule }).from(entretiensPerf).innerJoin(campagnes, eq(campagnes.id, entretiensPerf.idCampagne)).where(eq(entretiensPerf.idCollaborateur, id)).orderBy(desc(entretiensPerf.id)).limit(1);
      return R([e ? `Votre dernier entretien : « ${e.nom} », statut ${e.e.statut}${e.e.dateEntretien ? `, le ${frDate(e.e.dateEntretien)}` : ""}.` : "Aucun entretien n'est encore programmé pour vous."], [{ libelle: "Mes entretiens", href: "/performance" }]);
    }
    case "mutuelle": {
      const [d] = await db.select({ m: paieDossiers.mutuelle }).from(paieDossiers).where(eq(paieDossiers.idCollaborateur, id));
      return R([d?.m === "dispense" ? "Vous êtes **dispensé(e)** de la mutuelle d'entreprise (justificatif de dispense à renouveler selon votre situation)." : "Vous êtes **affilié(e)** à la mutuelle d'entreprise ; la cotisation figure sur votre bulletin."]);
    }
    case "minimum": {
      const { reglesValidees } = await import("./regles-paie-db");
      const { regleRetenue } = await import("./regles-paie");
      const rr = regleRetenue(await reglesValidees(db), "MIN_CONV", ref, c.niveauClassification);
      return R([rr ? `Le minimum conventionnel enregistré pour la classification ${c.niveauClassification} est de ${eu(rr.regle.valeur)} brut par mois à temps plein (source : ${rr.regle.reference})${rr.regle.fictive ? " ; attention, il s'agit d'une valeur de démonstration fictive, à vérifier" : ""}.` : `Aucun minimum conventionnel n'est enregistré pour la classification ${c.niveauClassification}.`, "Votre salaire ne peut pas être inférieur au plus élevé du SMIC et du minimum conventionnel applicables (proratisés selon votre temps de travail)."]);
    }
  }
  return null;
}

/** Transmet la question à la RH sous forme de démarche « Autre demande » (le salarié retrouve la réponse dans ses démarches). */
export async function transmettreRh(db: Db, a: Acteur, question: string): Promise<Resultat<{ id: number }>> {
  const q = question.trim();
  if (q.length < 10) return { ok: false, erreur: "Votre question doit faire au moins 10 caractères." };
  return creerDemandeAdmin(db, a, { type: "autre", commentaire: `Question posée à l'assistant RH : ${q}`.slice(0, 500) });
}
