/** États de fin de mois de la paie (lot 27) : livre de paie, récapitulatif des cotisations, virements SEPA, écritures comptables, aperçu DSN. Fonctions pures. */
import type { ResultatReg } from "./paie-reglementaire";
import { compacter, ibanValide, bicValide } from "./paie-admin";

export type BulletinEtat = {
  idCollaborateur: number; nom: string; prenom: string; service: string; numeroSecu: string; iban: string; bic: string; modePaiement: string; resultat: ResultatReg;
  soldeCp?: number; salaireMensuel?: number; // soldes de congés à la date de consultation (non historisés)
};
export type EmployeurEtat = { nom: string; siret: string; ape: string; urssaf: string; idcc: string; ibanEntreprise: string; bicEntreprise: string; jourPaiement: number };

const r2 = (x: number) => (Math.sign(x) * Math.round(Math.abs(x) * 100 + 1e-7)) / 100;
const somme = (l: number[]) => r2(l.reduce((a, b) => a + b, 0));

// ───────────── Livre de paie ─────────────
export function lignesLivrePaie(bs: BulletinEtat[]) {
  return bs.map((b) => {
    const t = b.resultat.totaux;
    return {
      matricule: b.idCollaborateur, nom: b.nom.toUpperCase(), prenom: b.prenom, service: b.service, heures: t.heures, brut: t.brut, cotisationsSalariales: t.cotisationsSalariales,
      netImposable: t.netImposable, netSocial: t.netSocial, netAvantImpot: t.netAvantImpot, pas: t.pas, retenues: Math.abs(t.retenuesApresImpot), netAPayer: t.netAPayer, cotisationsPatronales: t.cotisationsPatronales, reductions: r2(t.reductionRgdu + t.deductionHsPatronale), coutEmployeur: t.coutEmployeur,
    };
  });
}

// ───────────── Récapitulatif des cotisations par organisme ─────────────
export type LigneRecap = { organisme: string; code: string; libelle: string; risque: string; base: number; sal: number; pat: number; total: number };
export function recapCotisations(bs: BulletinEtat[]): { lignes: LigneRecap[]; parOrganisme: { organisme: string; sal: number; pat: number; total: number }[]; totalSal: number; totalPat: number } {
  const m = new Map<string, LigneRecap>();
  const reduction = { rgdu: 0, hs: 0, hsSal: 0 };
  for (const b of bs) {
    const t = b.resultat.totaux;
    reduction.rgdu += t.reductionRgdu; reduction.hs += t.deductionHsPatronale; reduction.hsSal += t.reductionHsSalariale;
    for (const c of b.resultat.cotisations) {
      const k = `${c.organisme}|${c.code}`;
      const x = m.get(k) ?? { organisme: c.organisme, code: c.code, libelle: c.libelle, risque: c.risque, base: 0, sal: 0, pat: 0, total: 0 };
      x.base += Math.max(c.baseSal, c.basePat); x.sal += c.montantSal; x.pat += c.montantPat; m.set(k, x);
    }
  }
  const lignes = [...m.values()].map((x) => ({ ...x, base: r2(x.base), sal: r2(x.sal), pat: r2(x.pat), total: r2(x.sal + x.pat) }));
  if (reduction.rgdu !== 0) lignes.push({ organisme: "URSSAF", code: "RGDU", libelle: "Réduction générale dégressive unique", risque: "Réductions", base: 0, sal: 0, pat: -r2(reduction.rgdu), total: -r2(reduction.rgdu) });
  if (reduction.hs > 0) lignes.push({ organisme: "URSSAF", code: "DED_HS", libelle: "Déduction forfaitaire patronale sur heures supplémentaires", risque: "Réductions", base: 0, sal: 0, pat: -r2(reduction.hs), total: -r2(reduction.hs) });
  if (reduction.hsSal > 0) lignes.push({ organisme: "URSSAF", code: "RED_HS_SAL", libelle: "Réduction de cotisations salariales sur heures supplémentaires", risque: "Réductions", base: 0, sal: -r2(reduction.hsSal), pat: 0, total: -r2(reduction.hsSal) });
  lignes.sort((a, b) => a.organisme.localeCompare(b.organisme, "fr") || a.risque.localeCompare(b.risque, "fr") || a.code.localeCompare(b.code));
  const orgs = [...new Set(lignes.map((l) => l.organisme))];
  const parOrganisme = orgs.map((o) => { const l = lignes.filter((x) => x.organisme === o); return { organisme: o, sal: somme(l.map((x) => x.sal)), pat: somme(l.map((x) => x.pat)), total: somme(l.map((x) => x.total)) }; });
  return { lignes, parOrganisme, totalSal: somme(parOrganisme.map((o) => o.sal)), totalPat: somme(parOrganisme.map((o) => o.pat)) };
}

// ───────────── Écritures comptables ─────────────
export type Ecriture = { date: string; journal: string; compte: string; libelle: string; debit: number; credit: number };
export function ecrituresComptables(bs: BulletinEtat[], dateFin: string, libellePeriode: string): { ecritures: Ecriture[]; totalDebit: number; totalCredit: number; equilibre: boolean } {
  const recap = recapCotisations(bs);
  const sum = (f: (r: ResultatReg["totaux"]) => number) => somme(bs.map((b) => f(b.resultat.totaux)));
  const brut = sum((t) => t.brut), pat = sum((t) => t.cotisationsPatronales), net = sum((t) => t.netAPayer), pas = sum((t) => t.pas), ret = somme(bs.map((b) => Math.abs(b.resultat.totaux.retenuesApresImpot)));
  const urssaf = recap.parOrganisme.find((o) => o.organisme === "URSSAF")?.total ?? 0;
  const autres = r2(recap.totalSal + recap.totalPat - urssaf);
  const e: Ecriture[] = [];
  const add = (compte: string, libelle: string, debit: number, credit: number) => { if (debit !== 0 || credit !== 0) e.push({ date: dateFin, journal: "PAIE", compte, libelle: `${libelle} ${libellePeriode}`, debit: r2(debit), credit: r2(credit) }); };
  add("641100", "Rémunérations du personnel", brut, 0);
  add("645000", "Charges de sécurité sociale et de prévoyance (part patronale)", pat, 0);
  add("421000", "Personnel - rémunérations dues (net à payer)", 0, net);
  add("431000", "URSSAF (cotisations salariales et patronales)", 0, urssaf);
  add("437000", "Autres organismes sociaux (retraite, chômage, prévoyance, mutuelle)", 0, autres);
  add("442100", "État - prélèvement à la source", 0, pas);
  add("427000", "Personnel - oppositions, acomptes et retenues sur salaire", 0, ret);
  const d = somme(e.map((x) => x.debit)), c = somme(e.map((x) => x.credit));
  const ecart = r2(d - c);
  if (ecart !== 0) add("428000", "Autres éléments de paie (avantages en nature, frais remboursés, titres-restaurant) - ajustement", ecart < 0 ? -ecart : 0, ecart > 0 ? ecart : 0);
  const td = somme(e.map((x) => x.debit)), tc = somme(e.map((x) => x.credit));
  return { ecritures: e, totalDebit: td, totalCredit: tc, equilibre: td === tc };
}

// ───────────── Virements SEPA (pain.001.001.03) ─────────────
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
/** Texte compatible SEPA : sans accents, caractères autorisés uniquement. */
export const texteSepa = (s: string, max = 70) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 /?:().,'+-]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
export type ResultatSepa = { xml: string; nbVirements: number; total: number; exclus: { nom: string; raison: string }[]; erreurs: string[] };
export function fichierSepa(bs: BulletinEtat[], emp: EmployeurEtat, annee: number, mois: number, libellePeriode: string, maintenant: Date): ResultatSepa {
  const exclus: ResultatSepa["exclus"] = [], erreurs: string[] = [];
  if (!ibanValide(emp.ibanEntreprise)) erreurs.push("IBAN de l'entreprise absent ou invalide (Paie > Paramètres de la paie complète).");
  if (!bicValide(emp.bicEntreprise)) erreurs.push("BIC de l'entreprise absent ou invalide.");
  const tx: { nom: string; iban: string; bic: string; montant: number; ref: string }[] = [];
  for (const b of bs) {
    const nom = `${b.prenom} ${b.nom}`;
    if (b.modePaiement !== "virement") { exclus.push({ nom, raison: "Paiement par chèque" }); continue; }
    if (!b.resultat.totaux.netAPayer || b.resultat.totaux.netAPayer <= 0) { exclus.push({ nom, raison: "Net à payer nul" }); continue; }
    if (!b.iban.trim()) { exclus.push({ nom, raison: "IBAN manquant" }); continue; }
    if (!ibanValide(b.iban)) { exclus.push({ nom, raison: "IBAN invalide" }); continue; }
    tx.push({ nom, iban: compacter(b.iban), bic: compacter(b.bic), montant: b.resultat.totaux.netAPayer, ref: `SAL${annee}${String(mois).padStart(2, "0")}-${b.idCollaborateur}` });
  }
  const total = somme(tx.map((t) => t.montant));
  const dernier = new Date(Date.UTC(annee, mois, 0)).getUTCDate();
  const jour = Math.min(Math.max(1, emp.jourPaiement || dernier), dernier);
  const exec = `${annee}-${String(mois).padStart(2, "0")}-${String(jour).padStart(2, "0")}`;
  const msg = `SAL-${annee}${String(mois).padStart(2, "0")}`;
  const m = (v: number) => v.toFixed(2);
  const lignes = tx.map((t) => `      <CdtTrfTxInf>
        <PmtId><EndToEndId>${xml(t.ref)}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="EUR">${m(t.montant)}</InstdAmt></Amt>${t.bic ? `\n        <CdtrAgt><FinInstnId><BIC>${xml(t.bic)}</BIC></FinInstnId></CdtrAgt>` : ""}
        <Cdtr><Nm>${xml(texteSepa(t.nom, 70))}</Nm></Cdtr>
        <CdtrAcct><Id><IBAN>${xml(t.iban)}</IBAN></Id></CdtrAcct>
        <RmtInf><Ustrd>${xml(texteSepa(`Salaire ${libellePeriode}`, 140))}</Ustrd></RmtInf>
      </CdtTrfTxInf>`).join("\n");
  const doc = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>${msg}</MsgId>
      <CreDtTm>${maintenant.toISOString().slice(0, 19)}</CreDtTm>
      <NbOfTxs>${tx.length}</NbOfTxs>
      <CtrlSum>${m(total)}</CtrlSum>
      <InitgPty><Nm>${xml(texteSepa(emp.nom, 70))}</Nm></InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${msg}-1</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <BtchBookg>true</BtchBookg>
      <NbOfTxs>${tx.length}</NbOfTxs>
      <CtrlSum>${m(total)}</CtrlSum>
      <PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl><CtgyPurp><Cd>SALA</Cd></CtgyPurp></PmtTpInf>
      <ReqdExctnDt>${exec}</ReqdExctnDt>
      <Dbtr><Nm>${xml(texteSepa(emp.nom, 70))}</Nm></Dbtr>
      <DbtrAcct><Id><IBAN>${xml(compacter(emp.ibanEntreprise))}</IBAN></Id></DbtrAcct>
      <DbtrAgt><FinInstnId><BIC>${xml(compacter(emp.bicEntreprise))}</BIC></FinInstnId></DbtrAgt>
      <ChrgBr>SLEV</ChrgBr>
${lignes}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>
`;
  return { xml: doc, nbVirements: tx.length, total, exclus, erreurs };
}

// ───────────── Aperçu DSN mensuelle (simulation) ─────────────
/** Aperçu lisible des données qu'une DSN mensuelle contiendrait : non transmissible, rubriques non codifiées. */
export function apercuDsn(bs: BulletinEtat[], emp: EmployeurEtat, annee: number, mois: number): string {
  const recap = recapCotisations(bs);
  const L: string[] = [];
  L.push("APERÇU DE LA DSN MENSUELLE - SIMULATION PÉDAGOGIQUE (fichier non transmissible à net-entreprises)");
  L.push(`Mois principal déclaré : ${String(mois).padStart(2, "0")}/${annee}`);
  L.push("");
  L.push("[ENTREPRISE]");
  L.push(`Raison sociale : ${emp.nom}`); L.push(`SIRET : ${emp.siret}`); L.push(`Code APE : ${emp.ape}`); L.push(`N° URSSAF : ${emp.urssaf}`); L.push(`Convention collective (IDCC) : ${emp.idcc}`);
  L.push(`Effectif déclaré : ${bs.length}`);
  L.push("");
  for (const b of bs) {
    const t = b.resultat.totaux;
    L.push(`[SALARIÉ] ${b.nom.toUpperCase()} ${b.prenom} - NIR ${b.numeroSecu ? compacter(b.numeroSecu) : "(manquant)"}`);
    L.push(`  Rémunération brute soumise : ${t.brut.toFixed(2)} | Net fiscal (imposable) : ${t.netImposable.toFixed(2)} | Montant net social : ${t.netSocial.toFixed(2)}`);
    L.push(`  Prélèvement à la source : taux ${t.tauxPas} % - montant ${t.pas.toFixed(2)} | Net versé : ${t.netAPayer.toFixed(2)} | Heures rémunérées : ${t.heures.toFixed(2)}`);
  }
  L.push("");
  L.push("[COTISATIONS PAR ORGANISME]");
  for (const o of recap.parOrganisme) L.push(`  ${o.organisme} : part salariale ${o.sal.toFixed(2)} + part patronale ${o.pat.toFixed(2)} = ${o.total.toFixed(2)}`);
  L.push(`  Total : ${(recap.totalSal + recap.totalPat).toFixed(2)}`);
  const pas = somme(bs.map((b) => b.resultat.totaux.pas));
  L.push(""); L.push(`[PRÉLÈVEMENT À LA SOURCE À REVERSER À LA DGFIP] ${pas.toFixed(2)}`);
  return L.join("\n") + "\n";
}

/** Anomalies bloquantes avant d'utiliser les états (NIR ou IBAN manquants, par exemple). */
export function anomaliesEtats(bs: BulletinEtat[]): string[] {
  const a: string[] = [];
  const sansNir = bs.filter((b) => !b.numeroSecu.trim()).length, sansIban = bs.filter((b) => b.modePaiement === "virement" && !b.iban.trim()).length;
  if (sansNir) a.push(`${sansNir} salarié${sansNir > 1 ? "s" : ""} sans numéro de Sécurité sociale (nécessaire à la DSN).`);
  if (sansIban) a.push(`${sansIban} salarié${sansIban > 1 ? "s" : ""} sans IBAN : exclus du fichier de virements.`);
  return a;
}

// ───────────── Provision pour congés payés ─────────────
export type LigneProvision = { idCollaborateur: number; nom: string; prenom: string; soldeCp: number; indemnite: number; charges: number; total: number };
/** Estimation de la provision : solde de congés × salaire journalier (salaire ÷ 21,67), majorée du taux de charges patronales observé sur le bulletin. */
export function provisionCp(bs: BulletinEtat[]): { lignes: LigneProvision[]; total: number } {
  const lignes = bs.filter((b) => (b.soldeCp ?? 0) > 0 && (b.salaireMensuel ?? 0) > 0).map((b) => {
    const t = b.resultat.totaux, taux = t.brut > 0 ? t.cotisationsPatronales / t.brut : 0;
    const indemnite = r2((b.soldeCp ?? 0) * ((b.salaireMensuel ?? 0) / 21.67)), charges = r2(indemnite * taux);
    return { idCollaborateur: b.idCollaborateur, nom: b.nom, prenom: b.prenom, soldeCp: b.soldeCp ?? 0, indemnite, charges, total: r2(indemnite + charges) };
  });
  return { lignes, total: somme(lignes.map((l) => l.total)) };
}
