import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db/connect";
import { collaborateurs, journalAudit, paieBulletins, paieDossiers, paiePeriodes } from "@/db/schema";
import type { Acteur } from "./gta-db";
import { getEntreprise } from "./parametres";
import { libelleMois, dernierJour } from "./paie";
import { getEntreprisePaie, type EntreprisePaie } from "./paie-reg-db";
import { genererXlsx } from "./xlsx";
import { anomaliesEtats, apercuDsn, ecrituresComptables, fichierSepa, lignesLivrePaie, provisionCp, recapCotisations, type BulletinEtat, type EmployeurEtat } from "./paie-etats";
import type { ResultatReg } from "./paie-reglementaire";

export const TYPES_ETAT = ["livre", "cotisations", "sepa", "ecritures", "dsn"] as const;
export type TypeEtat = (typeof TYPES_ETAT)[number];

export type DonneesEtats = { annee: number; mois: number; libelle: string; dateFin: string; bulletins: BulletinEtat[]; emp: EmployeurEtat };

/** Charge les bulletins validés (moteur complet) d'une période. Réservé aux RH. */
export async function chargerEtats(db: Db, a: Acteur, idPeriode: number): Promise<DonneesEtats | null> {
  if (a.role !== "RH_ADMIN") return null;
  const [p] = await db.select().from(paiePeriodes).where(eq(paiePeriodes.id, idPeriode));
  if (!p || p.moteur !== "complet" || p.statut !== "validee") return null;
  const l = await db.select({ b: paieBulletins, c: collaborateurs, d: paieDossiers }).from(paieBulletins)
    .innerJoin(collaborateurs, eq(collaborateurs.idCollaborateur, paieBulletins.idCollaborateur))
    .leftJoin(paieDossiers, eq(paieDossiers.idCollaborateur, paieBulletins.idCollaborateur))
    .where(and(eq(paieBulletins.idPeriode, idPeriode), eq(paieBulletins.moteur, "complet"))).orderBy(asc(collaborateurs.nom), asc(collaborateurs.prenom));
  const e = await getEntreprise(db);
  const figee = (p.parametres as { emp?: EntreprisePaie } | null)?.emp ?? await getEntreprisePaie(db);
  return {
    annee: p.annee, mois: p.mois, libelle: libelleMois(p.annee, p.mois), dateFin: dernierJour(p.annee, p.mois),
    emp: { nom: e.nom, siret: figee.siret, ape: figee.ape, urssaf: figee.urssaf, idcc: figee.idcc, ibanEntreprise: figee.ibanEntreprise, bicEntreprise: figee.bicEntreprise, jourPaiement: figee.jourPaiement },
    bulletins: l.map(({ b, c, d }) => ({
      idCollaborateur: c.idCollaborateur, nom: c.nom, prenom: c.prenom, service: c.codeService, numeroSecu: d?.numeroSecu ?? "", iban: d?.iban ?? "", bic: d?.bic ?? "",
      modePaiement: d?.modePaiement ?? "virement", resultat: b.detail as ResultatReg,
      soldeCp: Number(c.soldeCp), salaireMensuel: Math.round(Number(c.salaireBrutMensuel) * Number(c.tauxTempsTravail) * 100) / 100,
    })),
  };
}

export type Fichier = { nom: string; type: string; contenu: string | Uint8Array };

export async function produireEtat(db: Db, a: Acteur, idPeriode: number, type: TypeEtat): Promise<Fichier | null> {
  const d = await chargerEtats(db, a, idPeriode);
  if (!d) return null;
  const suffixe = `${d.annee}-${String(d.mois).padStart(2, "0")}`;
  await db.insert(journalAudit).values({ idUtilisateur: a.idUtilisateur, action: "paie_etat_exporte", objet: String(idPeriode), detail: { type } });
  if (type === "livre") {
    const colonnes = [
      { titre: "Matricule", cle: "matricule", format: "entier" as const }, { titre: "Nom", cle: "nom", largeur: 20 }, { titre: "Prénom", cle: "prenom", largeur: 18 }, { titre: "Service", cle: "service" },
      { titre: "Heures", cle: "heures", format: "decimal" as const }, { titre: "Brut", cle: "brut", format: "euro2" as const }, { titre: "Cotisations salariales", cle: "cotisationsSalariales", format: "euro2" as const },
      { titre: "Net imposable", cle: "netImposable", format: "euro2" as const }, { titre: "Montant net social", cle: "netSocial", format: "euro2" as const }, { titre: "Net avant impôt", cle: "netAvantImpot", format: "euro2" as const },
      { titre: "Prélèvement à la source", cle: "pas", format: "euro2" as const }, { titre: "Retenues sur net", cle: "retenues", format: "euro2" as const }, { titre: "Net à payer", cle: "netAPayer", format: "euro2" as const },
      { titre: "Cotisations patronales", cle: "cotisationsPatronales", format: "euro2" as const }, { titre: "Réductions patronales", cle: "reductions", format: "euro2" as const }, { titre: "Coût employeur", cle: "coutEmployeur", format: "euro2" as const },
    ];
    const lignes = lignesLivrePaie(d.bulletins);
    const tot: Record<string, string | number | null> = { matricule: null, nom: "TOTAL", prenom: "", service: "" };
    for (const c of colonnes) if (!(c.cle in tot)) tot[c.cle] = Math.round(lignes.reduce((s, l) => s + (l as unknown as Record<string, number>)[c.cle], 0) * 100) / 100;
    const rec = recapCotisations(d.bulletins);
    const prov = provisionCp(d.bulletins);
    const x = await genererXlsx(`Livre de paie ${d.libelle}`, [
      { nom: "Livre de paie", colonnes, lignes: [...lignes as unknown as Record<string, string | number | null>[], tot] },
      { nom: "Cotisations par organisme", colonnes: [{ titre: "Organisme", cle: "organisme", largeur: 18 }, { titre: "Risque", cle: "risque", largeur: 22 }, { titre: "Cotisation", cle: "libelle", largeur: 60 }, { titre: "Base", cle: "base", format: "euro2" }, { titre: "Part salariale", cle: "sal", format: "euro2" }, { titre: "Part patronale", cle: "pat", format: "euro2" }, { titre: "Total", cle: "total", format: "euro2" }], lignes: rec.lignes as unknown as Record<string, string | number | null>[] },
      { nom: "Provision congés payés", colonnes: [{ titre: "Matricule", cle: "idCollaborateur", format: "entier" }, { titre: "Nom", cle: "nom", largeur: 20 }, { titre: "Prénom", cle: "prenom", largeur: 18 }, { titre: "Solde de congés (jours)", cle: "soldeCp", format: "decimal" }, { titre: "Indemnité", cle: "indemnite", format: "euro2" }, { titre: "Charges patronales", cle: "charges", format: "euro2" }, { titre: "Provision", cle: "total", format: "euro2" }], lignes: prov.lignes as unknown as Record<string, string | number | null>[] },
    ]);
    return { nom: `livre-de-paie-${suffixe}.xlsx`, type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", contenu: x };
  }
  if (type === "cotisations") {
    const rec = recapCotisations(d.bulletins);
    const f = (v: number) => v.toFixed(2).replace(".", ",");
    const l = ["Organisme;Risque;Code;Cotisation;Base;Part salariale;Part patronale;Total", ...rec.lignes.map((x) => [x.organisme, x.risque, x.code, `"${x.libelle}"`, f(x.base), f(x.sal), f(x.pat), f(x.total)].join(";")), ...rec.parOrganisme.map((o) => [`TOTAL ${o.organisme}`, "", "", "", "", f(o.sal), f(o.pat), f(o.total)].join(";"))];
    return { nom: `recapitulatif-cotisations-${suffixe}.csv`, type: "text/csv; charset=utf-8", contenu: "﻿" + l.join("\r\n") + "\r\n" };
  }
  if (type === "ecritures") {
    const e = ecrituresComptables(d.bulletins, d.dateFin, d.libelle);
    const f = (v: number) => (v ? v.toFixed(2).replace(".", ",") : "");
    const l = ["Date;Journal;Compte;Libellé;Débit;Crédit", ...e.ecritures.map((x) => [x.date, x.journal, x.compte, `"${x.libelle}"`, f(x.debit), f(x.credit)].join(";"))];
    return { nom: `ecritures-paie-${suffixe}.csv`, type: "text/csv; charset=utf-8", contenu: "﻿" + l.join("\r\n") + "\r\n" };
  }
  if (type === "sepa") {
    const s = fichierSepa(d.bulletins, d.emp, d.annee, d.mois, d.libelle, new Date());
    if (s.erreurs.length) return { nom: "erreur.txt", type: "text/plain; charset=utf-8", contenu: s.erreurs.join("\n") };
    return { nom: `virements-salaires-${suffixe}.xml`, type: "application/xml; charset=utf-8", contenu: s.xml };
  }
  return { nom: `apercu-dsn-${suffixe}.txt`, type: "text/plain; charset=utf-8", contenu: apercuDsn(d.bulletins, d.emp, d.annee, d.mois) };
}
export { anomaliesEtats };
