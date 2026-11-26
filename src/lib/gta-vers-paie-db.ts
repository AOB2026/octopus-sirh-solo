import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { gtaPeriodes, journalAudit, paiePeriodes } from "@/db/schema";
import type { Acteur, Resultat } from "./gta-db";
import { cloturerPeriode, dernierJ } from "./gta-periodes-db";
import { salariesGta, validerJourneesEnMasse } from "./gta-temps-db";
import { importerVariablesGta } from "./gta-export-paie";
import { ouvrirPeriodeComplete } from "./paie-reg-db";

/**
 * « Valider la GTA et l'envoyer en paie » (lot 76) : en un clic, la RH
 *  1. valide les journées sans anomalie bloquante ;
 *  2. clôture la période GTA (variables figées) — refusée s'il reste des anomalies bloquantes ou des journées non validées ;
 *  3. ouvre la période de paie complète du mois si besoin (jamais une période déjà validée) ;
 *  4. importe les variables GTA dans la paie (heures sup., complémentaires, absences…), sans doublon.
 * Chaque étape est tracée ; un échec arrête la suite et dit précisément quoi corriger.
 */
export type BilanGtaPaie = { journeesValidees: number; ecartees: number; cloturee: boolean; periodePaie: number; periodeOuverte: boolean; importes: number; rejetes: { id: number; nom: string; motif: string }[] };

export async function validerGtaVersPaie(db: Db, a: Acteur, annee: number, mois: number, aujourdhui: string): Promise<Resultat<BilanGtaPaie> & { etape?: string }> {
  if (a.role !== "RH_ADMIN") return { ok: false, erreur: "Réservé à la RH (responsable GTA et paie)." };
  if (!Number.isInteger(annee) || mois < 1 || mois > 12) return { ok: false, erreur: "Période invalide." };
  const debut = `${annee}-${String(mois).padStart(2, "0")}-01`, fin = dernierJ(annee, mois);
  if (fin >= aujourdhui) return { ok: false, erreur: "Le mois n'est pas terminé : la GTA se valide à partir du lendemain du dernier jour." };
  const [pp] = await db.select().from(paiePeriodes).where(and(eq(paiePeriodes.annee, annee), eq(paiePeriodes.mois, mois)));
  if (pp && pp.statut === "validee") return { ok: false, erreur: "La paie de ce mois est déjà validée : les variables GTA ne peuvent plus y être envoyées." };
  if (pp && pp.moteur !== "complet") return { ok: false, erreur: "La paie de ce mois utilise le moteur simplifié : l'envoi automatique concerne la paie complète." };

  const [g] = await db.select().from(gtaPeriodes).where(and(eq(gtaPeriodes.annee, annee), eq(gtaPeriodes.mois, mois)));
  let journeesValidees = 0, ecartees = 0, cloturee = g?.statut === "cloturee";
  if (!cloturee) {
    const ids = (await salariesGta(db, a)).map((c) => c.idCollaborateur);
    const v = await validerJourneesEnMasse(db, a, ids, debut, fin, aujourdhui);
    if (!v.ok) return { ...v, etape: "validation" };
    journeesValidees = v.validees; ecartees = v.ecartees.length;
    const c = await cloturerPeriode(db, a, annee, mois, aujourdhui);
    if (!c.ok) return { ok: false, etape: "cloture", erreur: `${journeesValidees} journée(s) validée(s), mais la clôture est impossible : ${c.erreur}` };
    cloturee = true;
  }
  let periodePaie = pp?.id ?? 0, periodeOuverte = false;
  if (!pp) {
    const o = await ouvrirPeriodeComplete(db, a, annee, mois) as unknown as { ok?: boolean; id?: number; erreur?: string };
    const [n] = await db.select().from(paiePeriodes).where(and(eq(paiePeriodes.annee, annee), eq(paiePeriodes.mois, mois)));
    if (!n) return { ok: false, etape: "ouverture", erreur: `GTA clôturée, mais la période de paie n'a pas pu être ouverte${o?.erreur ? ` : ${o.erreur}` : ""}.` };
    periodePaie = n.id; periodeOuverte = true;
  }
  const imp = await importerVariablesGta(db, a, periodePaie);
  if (!imp.ok) return { ok: false, etape: "import", erreur: `GTA clôturée, mais l'import en paie a échoué : ${imp.erreur}` };
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "gta_validee_paie", objet: `gta-periode:${annee}-${mois}`, detail: { journeesValidees, ecartees, periodePaie, periodeOuverte, importes: imp.importes, rejetes: imp.rejetes.length } });
  return { ok: true, journeesValidees, ecartees, cloturee, periodePaie, periodeOuverte, importes: imp.importes, rejetes: imp.rejetes };
}
