import { ajouterLogo } from "./logo-pdf";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import type { Entreprise } from "./parametres";
import type { EntreprisePaie } from "./paie-reg-db";
import type { ResultatReg } from "./paie-reglementaire";
import { LIBELLE_CATEGORIE, type Categorie } from "./paie-reglementaire";
import { frDate, ancienneteEnMois } from "./gta";
import { euros, sûr } from "./bulletin-pdf";
import { formaterNir, masquerIban } from "./paie-admin";
import { COULEUR, type CalendrierPaie } from "./calendrier-paie";
import { expliquerBulletin } from "./bulletin-explication";

export type DonneesBulletinReg = {
  libellePeriode: string; debut: string; fin: string;
  idCollaborateur: number; prenom: string; nom: string; poste: string; classification: string; typeContrat: string; service: string; dateEmbauche: string;
  categorie: Categorie; tauxTemps: number; numeroSecu: string; iban: string; modePaiement: "virement" | "cheque";
  resultat: ResultatReg;
  calendrier?: CalendrierPaie;
  /** Adresse postale du salarié (informations personnelles), facultative. */
  adresse?: { ligne: string; codePostal: string; ville: string } | null;
};
export type OptionsBulletin = { explication?: boolean };

const ORDRE_RISQUES = ["Santé", "Accidents du travail", "Retraite", "Famille", "Chômage", "Prévoyance", "Autres contributions", "Autres", "CSG / CRDS"];
const TITRE_RISQUE: Record<string, string> = {
  "Santé": "SANTÉ", "Accidents du travail": "ACCIDENTS DU TRAVAIL - MALADIES PROFESSIONNELLES", "Retraite": "RETRAITE", "Famille": "FAMILLE", "Chômage": "ASSURANCE CHÔMAGE",
  "Prévoyance": "PRÉVOYANCE", "Autres contributions": "AUTRES CONTRIBUTIONS DUES PAR L'EMPLOYEUR", "Autres": "AUTRES", "CSG / CRDS": "CSG / CRDS",
};
const nb = (n: number | null) => (n === null ? "" : String(Math.round(n * 1000) / 1000).replace(".", ","));
const neg = (n: number) => (n === 0 ? "" : `${euros(Math.abs(n))}${n < 0 ? " -" : ""}`);

/** Une ligne du tableau principal. Les montants salariés négatifs sont des retenues (affichées « 12,34 - », comme sur un bulletin papier). */
type Ligne = { lib: string; style?: "section" | "total" | "info"; base?: number | null; tauxS?: number | null; montS?: number | null; tauxE?: number | null; montE?: number | null; retrait?: boolean };

/**
 * Bulletin de paie au format « clarifié » (lot 74) : bloc employeur encadré, identité du salarié et adresse, tableau unique
 * Libellé / Base / Salarié (taux, montant) / Employeur (taux, montant) organisé par risque, calendrier du mois en colonne,
 * net avant impôt, prélèvement à la source, net payé, cumuls et compteurs. Option : page « Comprendre mon bulletin ».
 */
export async function genererBulletinRegPdf(d: DonneesBulletinReg, e: Entreprise, ep: EntreprisePaie, o: OptionsBulletin = {}): Promise<Uint8Array> {
  const r = d.resultat, t = r.totaux;
  const pdf = await PDFDocument.create();
  pdf.setTitle(sûr(`Bulletin de paie ${d.libellePeriode} - ${d.prenom} ${d.nom}`)); pdf.setProducer("Octopus SIRH");
  pdf.setSubject(o.explication ? "Bulletin de paie expliqué (simulation pédagogique)" : "Bulletin de paie (simulation pédagogique)");
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold);
  const noir = rgb(0, 0, 0), gris = rgb(0.38, 0.38, 0.4), bleu = rgb(0.1, 0.2, 0.45), filet = rgb(0.55, 0.55, 0.58), fond = rgb(0.93, 0.94, 0.97);
  const LP = 595.28, H = 841.89, M = 30, W = LP - 2 * M;
  let page: PDFPage = pdf.addPage([LP, H]);

  const txt = (s: string, x: number, y: number, op: { size?: number; bold?: boolean; color?: RGB; droite?: boolean; centre?: boolean; max?: number } = {}) => {
    const f: PDFFont = op.bold ? G : N, size = op.size ?? 7.5; let v = sûr(s);
    if (op.max) { const orig = v; while (f.widthOfTextAtSize(v, size) > op.max && v.length > 4) v = v.slice(0, -2); if (v !== orig) v = v.trimEnd() + "..."; }
    const w = f.widthOfTextAtSize(v, size);
    page.drawText(v, { x: op.droite ? x - w : op.centre ? x - w / 2 : x, y, size, font: f, color: op.color ?? noir });
  };
  const cadre = (x: number, y: number, w: number, h: number, op: { fond?: RGB; ep?: number } = {}) => page.drawRectangle({ x, y, width: w, height: h, borderColor: filet, borderWidth: op.ep ?? 0.6, color: op.fond });
  const vline = (x: number, y1: number, y2: number, ep = 0.5) => page.drawLine({ start: { x, y: y1 }, end: { x, y: y2 }, thickness: ep, color: filet });
  const hline = (x1: number, x2: number, y: number, ep = 0.5) => page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: ep, color: filet });

  // ── En-tête répété sur chaque page du bulletin : bloc employeur, titre, identité du salarié
  const anc = Math.floor(ancienneteEnMois(d.dateEmbauche, d.fin) / 12);
  const entete = (): number => {
    const yh = H - 30;
    cadre(M, yh - 70, 232, 70, { ep: 0.9 });
    txt(e.nom.toUpperCase(), M + 5, yh - 11, { bold: true, size: 8, max: 222 });
    const adr = e.adresse.split(/,\s*/);
    adr.slice(0, 2).forEach((l, i) => txt(l, M + 5, yh - 21 - i * 9, { size: 7.5, max: 222 }));
    txt(`N° SIRET ${ep.siret}`, M + 5, yh - 43, { bold: true, size: 7.5, max: 222 });
    txt(`Code NAF ${ep.ape}`, M + 5, yh - 52, { bold: true, size: 7.5, max: 222 });
    txt(`URSSAF ${ep.urssaf}`, M + 5, yh - 61, { size: 7, color: gris, max: 222 });
    const xt = M + 246;
    txt("BULLETIN DE PAIE", xt, yh - 14, { bold: true, size: 17 });
    txt(`Paie du ${frDate(d.debut)} au ${frDate(d.fin)}`, xt, yh - 28, { size: 7.5 });
    txt(`Réglé le ${frDate(d.fin)}`, xt, yh - 37, { size: 7.5 });
    txt(d.modePaiement === "cheque" ? "Paiement par chèque" : d.iban ? `IBAN ${masquerIban(d.iban)}` : "Virement (IBAN à compléter)", xt, yh - 46, { size: 7.5, max: 170 });
    if (/rectificatif/.test(d.libellePeriode)) txt(d.libellePeriode.replace(/^.*?- /, ""), xt, yh - 58, { size: 7.5, bold: true, color: rgb(0.7, 0.1, 0.1), max: 280 });

    // Identité du salarié (gauche) et adresse (droite, sous le titre)
    let y = yh - 86;
    txt("Centre URSSAF", M, y, { bold: true, size: 7.5 }); txt(ep.urssaf, M + 72, y, { size: 7.5, max: 160 });
    y -= 15;
    const champs: [string, string][] = [
      ["Matricule", String(d.idCollaborateur)], ["N° Séc. sociale", d.numeroSecu ? formaterNir(d.numeroSecu) : "non renseigné"],
      ["Date d'entrée", frDate(d.dateEmbauche)], ["Ancienneté", `${anc} an${anc > 1 ? "s" : ""}`],
    ];
    const champs2: [string, string][] = [
      ["Statut", LIBELLE_CATEGORIE[d.categorie]], ["Emploi", d.poste], ["Classification", d.classification],
      ["Contrat", `${d.typeContrat} · ${Math.round(d.tauxTemps * 100)} %`], ["Service", d.service],
    ];
    champs.forEach(([l, v], i) => { txt(l, M, y - i * 9.5, { bold: true, size: 7.5 }); txt(v, M + 72, y - i * 9.5, { size: 7.5, max: 170 }); });
    y -= champs.length * 9.5 + 6;
    champs2.forEach(([l, v], i) => { txt(l, M, y - i * 9.5, { bold: true, size: 7.5 }); txt(v, M + 72, y - i * 9.5, { size: 7.5, max: 190 }); });
    const ya = yh - 112;
    txt(`${d.prenom} ${d.nom.toUpperCase()}`, M + 300, ya, { bold: true, size: 8.5, max: 230 });
    if (d.adresse?.ligne) {
      txt(d.adresse.ligne.toUpperCase(), M + 300, ya - 11, { bold: true, size: 8, max: 230 });
      txt(`${d.adresse.codePostal}  ${d.adresse.ville.toUpperCase()}`, M + 300, ya - 33, { bold: true, size: 8, max: 230 });
    } else txt("Adresse non renseignée", M + 300, ya - 11, { size: 7.5, color: gris });
    y -= champs2.length * 9.5 + 4;
    txt(`Conv. collective  ${ep.convention} (IDCC ${ep.idcc})`, M, y, { size: 7, max: W });
    return y - 8;
  };

  // ── Lignes du tableau principal
  const lignes: Ligne[] = [];
  for (const l of r.remuneration) lignes.push({ lib: l.libelle, base: l.quantite, tauxS: l.taux, montS: l.montant });
  lignes.push({ lib: "BRUT", style: "total", montS: t.brut });
  const groupes = [...new Set(r.cotisations.map((c) => c.risque))].sort((a, b) => (ORDRE_RISQUES.indexOf(a) + 100) % 100 - (ORDRE_RISQUES.indexOf(b) + 100) % 100);
  for (const gp of groupes) {
    const ls = r.cotisations.filter((c) => c.risque === gp && (c.montantSal !== 0 || c.montantPat !== 0));
    if (!ls.length) continue;
    lignes.push({ lib: TITRE_RISQUE[gp] ?? gp.toUpperCase(), style: "section" });
    for (const c of ls) {
      const base = c.baseSal > 0 ? c.baseSal : c.basePat;
      lignes.push({ lib: c.libelle, retrait: true, base: base > 0 ? base : null, tauxS: c.tauxSal > 0 ? c.tauxSal : null, montS: c.montantSal ? -c.montantSal : null, tauxE: c.tauxPat > 0 ? c.tauxPat : null, montE: c.montantPat || null });
    }
  }
  if (t.reductionHsSalariale > 0) lignes.push({ lib: "Réduction de cotisations salariales sur heures supplémentaires", retrait: true, montS: t.reductionHsSalariale });
  if (t.reductionRgdu !== 0) lignes.push({ lib: `${t.reductionRgdu < 0 ? "Reprise de la réduction générale" : "Réduction générale dégressive unique"} (coef. ${nb(t.coefficientRgdu)})`, retrait: true, montE: -t.reductionRgdu });
  if (t.deductionHsPatronale > 0) lignes.push({ lib: "Déduction forfaitaire patronale sur heures supplémentaires", retrait: true, montE: -t.deductionHsPatronale });
  lignes.push({ lib: "TOTAL DES COTISATIONS ET CONTRIBUTIONS", style: "total", montS: -t.cotisationsSalariales, montE: t.cotisationsPatronales });
  lignes.push({ lib: "MONTANT NET SOCIAL", style: "total", montS: t.netSocial });
  const an = r.remuneration.filter((l) => /avantage en nature/i.test(l.libelle)).reduce((a, l) => a + l.montant, 0);
  if (an > 0) lignes.push({ lib: "Avantages en nature (déjà reçus, non versés)", montS: -an });
  for (const l of r.netLignes.filter((x) => x.moment === "avant_impot")) lignes.push({ lib: l.libelle, base: l.quantite, tauxS: l.taux, montS: l.montant });

  // ── Géométrie du tableau : Libellé | Base | Salarié (Taux, Montant) | Employeur (Taux, Montant) || Calendrier
  const cal = d.calendrier?.affiche ? d.calendrier : null;
  const XC = cal ? M + W - 78 : M + W; // début de la colonne calendrier
  const TW = (cal ? XC - 6 : M + W) - M;
  const col = { lib: M, base: M + TW * 0.47, ts: M + TW * 0.585, ms: M + TW * 0.675, te: M + TW * 0.81, me: M + TW * 0.9, fin: M + TW };
  const RH = 9.4, BAS_SUITE = 64, HAUT_BAS = 236; // hauteur du bloc final (net, impôt, cumuls, compteurs)

  const enteteTableau = (y: number) => {
    const h = 22;
    cadre(M, y - h, TW, h, { fond: fond });
    txt("Libellé", (col.lib + col.base) / 2, y - 14, { bold: true, size: 7.5, centre: true });
    txt("Base", (col.base + col.ts) / 2, y - 14, { bold: true, size: 7.5, centre: true });
    txt("SALARIÉ", (col.ts + col.te) / 2, y - 8, { bold: true, size: 7, centre: true });
    txt("Taux", (col.ts + col.ms) / 2, y - 18, { bold: true, size: 6.5, centre: true }); txt("Montant", (col.ms + col.te) / 2, y - 18, { bold: true, size: 6.5, centre: true });
    txt("EMPLOYEUR", (col.te + col.fin) / 2, y - 8, { bold: true, size: 7, centre: true });
    txt("Taux", (col.te + col.me) / 2, y - 18, { bold: true, size: 6.5, centre: true }); txt("Montant", (col.me + col.fin) / 2, y - 18, { bold: true, size: 6.5, centre: true });
    hline(col.ts, col.fin, y - 11, 0.4);
    for (const x of [col.base, col.ts, col.te]) vline(x, y, y - h);
    for (const x of [col.ms, col.me]) vline(x, y - 11, y - h, 0.4);
    if (cal) {
      cadre(XC, y - h, 78, h, { fond: fond });
      txt("CALENDRIER", XC + 39, y - 8, { bold: true, size: 7, centre: true });
      txt("Jour", XC + 15, y - 18, { bold: true, size: 6.5, centre: true }); txt("Événement", XC + 53, y - 18, { bold: true, size: 6.5, centre: true });
      hline(XC, XC + 78, y - 11, 0.4); vline(XC + 30, y - 11, y - h, 0.4);
    }
    return y - h;
  };
  const cadreCorps = (yHaut: number, yBas: number) => {
    cadre(M, yBas, TW, yHaut - yBas);
    for (const x of [col.base, col.ts, col.ms, col.te, col.me]) vline(x, yHaut, yBas, 0.4);
  };
  const dessinerLigne = (l: Ligne, y: number) => {
    const sec = l.style === "section", tot = l.style === "total";
    txt(l.lib, col.lib + (l.retrait ? 4 : 3), y, { size: sec ? 6.8 : 7.2, bold: sec || tot, color: l.style === "info" ? gris : noir, max: col.base - col.lib - 7 });
    if (l.base !== undefined && l.base !== null) txt(nb(l.base), col.ts - 3, y, { size: 7.2, droite: true });
    if (l.tauxS !== undefined && l.tauxS !== null) txt(nb(l.tauxS), col.ms - 3, y, { size: 7.2, droite: true });
    if (l.montS !== undefined && l.montS !== null) txt(neg(l.montS), col.te - 3, y, { size: 7.2, droite: true, bold: tot });
    if (l.tauxE !== undefined && l.tauxE !== null) txt(nb(l.tauxE), col.me - 3, y, { size: 7.2, droite: true });
    if (l.montE !== undefined && l.montE !== null) txt(neg(l.montE), col.fin - 3, y, { size: 7.2, droite: true, bold: tot });
  };
  const dessinerCalendrier = (yHaut: number, yBas: number) => {
    if (!cal) return;
    cadre(XC, yBas, 78, yHaut - yBas); vline(XC + 30, yHaut, yBas, 0.4);
    const hx = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
    const pas = Math.min(RH, (yHaut - yBas - 6) / cal.jours.length);
    cal.jours.forEach((j, i) => {
      const y = yHaut - 9 - i * pas;
      txt(`${j.lettre} ${String(j.jour).padStart(2, "0")}`, XC + 4, y, { size: 6.5 });
      const code = j.demi ? `${j.demi.matin}/${j.demi.apresMidi}` : j.heuresAbsence ? `${j.code}*` : j.code;
      if (code !== "TR" && code !== "RE") { page.drawRectangle({ x: XC + 32, y: y - 2, width: 43, height: pas - 0.8, color: hx(COULEUR[j.demi ? j.demi.apresMidi : j.code]) }); txt(code, XC + 35, y, { size: 6.5, bold: true }); }
      else if (code === "RE") txt("repos", XC + 35, y, { size: 6, color: gris });
    });
  };

  // ── Pagination : le tableau descend jusqu'au bloc final sur la dernière page, jusqu'au pied de page sinon
  let y = enteteTableau(entete());
  let i = 0, premiere = true;
  for (;;) {
    const yHaut = y, restant = lignes.length - i;
    const capFin = Math.floor((yHaut - HAUT_BAS - 6) / RH), capPleine = Math.floor((yHaut - BAS_SUITE - 6) / RH);
    const calMin = premiere && cal ? Math.ceil((cal.jours.length * RH + 8) / RH) : 0;
    if (restant <= capFin) {
      const n = Math.max(restant, Math.min(calMin, capFin));
      const yBas = yHaut - n * RH - 6;
      cadreCorps(yHaut, yBas);
      for (let k = 0; k < restant; k++) dessinerLigne(lignes[i + k], yHaut - 9 - k * RH);
      if (premiere) dessinerCalendrier(yHaut, yBas);
      y = yBas; break;
    }
    const n = Math.min(restant, capPleine);
    const yBas = yHaut - capPleine * RH - 6;
    cadreCorps(yHaut, yBas);
    for (let k = 0; k < n; k++) dessinerLigne(lignes[i + k], yHaut - 9 - k * RH);
    if (premiere) dessinerCalendrier(yHaut, yBas);
    i += n; premiere = false;
    page = pdf.addPage([LP, H]);
    y = entete();
    if (i >= lignes.length) break;
    y = enteteTableau(y);
  }

  // ── Bloc final : net avant impôt, prélèvement à la source, net payé, cumuls, compteurs
  y -= 10;
  const allegements = Math.max(0, t.reductionRgdu) + t.deductionHsPatronale;
  const xm = M + W * 0.62;
  cadre(M, y - 30, W, 30);
  vline(xm, y, y - 30); hline(M, M + W, y - 15, 0.4);
  txt("NET À PAYER AVANT IMPÔT SUR LE REVENU", M + 4, y - 10, { bold: true, size: 8 }); txt(euros(t.netAvantImpot), xm - 4, y - 10, { bold: true, size: 8.5, droite: true });
  txt("dont titres-restaurant, retenues et avantages déjà déduits", M + 4, y - 25, { size: 6.5, color: gris });
  txt("Allègement de cotisations employeur", xm + 4, y - 10, { size: 7 }); txt(euros(allegements), M + W - 4, y - 10, { size: 7.5, droite: true });
  txt("Total versé par l'employeur", xm + 4, y - 25, { size: 7, bold: true }); txt(euros(t.coutEmployeur), M + W - 4, y - 25, { size: 7.5, bold: true, droite: true });
  y -= 38;

  // Prélèvement à la source
  const cp = [M, M + W * 0.42, M + W * 0.6, M + W * 0.8, M + W];
  cadre(M, y - 26, W, 26, {}); page.drawRectangle({ x: M, y: y - 11, width: W, height: 11, color: fond }); hline(M, M + W, y - 11, 0.4);
  for (const x of cp.slice(1, 4)) vline(x, y, y - 26, 0.4);
  [["Impôt sur le revenu", 0], ["Base", 1], [t.modePas === "neutre" ? "Taux neutre" : "Taux personnalisé", 2], ["Montant", 3]].forEach(([l, k]) => txt(String(l), (cp[Number(k)] + cp[Number(k) + 1]) / 2, y - 8.5, { bold: true, size: 7, centre: true }));
  txt("Impôt sur le revenu prélevé à la source", M + 4, y - 21, { size: 7.2 });
  txt(euros(t.netImposable), cp[2] - 4, y - 21, { size: 7.2, droite: true }); txt(t.modePas === "aucun" ? "-" : `${nb(t.tauxPas)} %`, cp[3] - 4, y - 21, { size: 7.2, droite: true }); txt(neg(-t.pas) || "0,00", cp[4] - 4, y - 21, { size: 7.2, droite: true });
  y -= 30;
  for (const l of r.netLignes.filter((x) => x.moment === "apres_impot")) { txt(l.libelle, M + 4, y - 8, { size: 7.2, max: 360 }); txt(neg(l.montant), M + W - 4, y - 8, { size: 7.2, droite: true }); y -= 10; }

  // Net payé
  const xn = M + W * 0.55;
  page.drawRectangle({ x: xn, y: y - 22, width: M + W - xn, height: 20, color: bleu });
  page.drawText(sûr("Net à payer au salarié"), { x: xn + 8, y: y - 15, size: 9.5, font: G, color: rgb(1, 1, 1) });
  const sn = sûr(`${euros(t.netAPayer)} EUR`); page.drawText(sn, { x: M + W - 8 - G.widthOfTextAtSize(sn, 11), y: y - 15.5, size: 11, font: G, color: rgb(1, 1, 1) });
  txt(`Paiement par ${d.modePaiement === "cheque" ? "chèque" : "virement"} le ${frDate(d.fin)}`, M, y - 15, { size: 7, color: gris });
  y -= 32;

  // Cumuls
  const c = r.cumuls;
  const tetes = ["", "Brut", "Base S.S. plafonnée", "Plafond S.S.", "Net imposable", "Heures", "Impôt prélevé", "Net payé"];
  const mois = ["Mois", euros(t.brut), euros(t.assiettePlafonnee), euros(t.plafondEffectif), euros(t.netImposable), nb(t.heures), euros(t.pas), euros(t.netAPayer)];
  const cumul = [`Cumul ${d.fin.slice(0, 4)}`, euros(c.brut), "", "", euros(c.netImposable), nb(c.heures), euros(c.pas), euros(c.netAPayer)];
  const lc = W / tetes.length;
  cadre(M, y - 33, W, 33); page.drawRectangle({ x: M, y: y - 11, width: W, height: 11, color: fond });
  hline(M, M + W, y - 11, 0.4); hline(M, M + W, y - 22, 0.4);
  tetes.forEach((h, k) => { if (k) vline(M + k * lc, y, y - 33, 0.4); txt(h, M + k * lc + lc / 2, y - 8.5, { bold: true, size: 6.5, centre: true }); });
  [mois, cumul].forEach((row, j) => row.forEach((v, k) => txt(v, k ? M + (k + 1) * lc - 4 : M + 4, y - 19 - j * 11, { size: 7, droite: k > 0, bold: k === 0 })));
  y -= 40;

  // Compteurs de congés
  const wc = W / 2;
  cadre(M, y - 33, W, 33); page.drawRectangle({ x: M, y: y - 11, width: W, height: 11, color: fond }); hline(M, M + W, y - 11, 0.4); vline(M + wc, y, y - 33);
  txt("CONGÉS PAYÉS (jours ouvrables)", M + wc / 2, y - 8.5, { bold: true, size: 7, centre: true }); txt("RTT (jours)", M + wc + wc / 2, y - 8.5, { bold: true, size: 7, centre: true });
  const cpt = r.compteurs;
  for (const [k, [acq, solde]] of [[cpt.cpAcquis ?? 0, cpt.soldeCp], [cpt.rttAcquis ?? 0, cpt.soldeRtt]].entries()) {
    const x0 = M + k * wc;
    txt("Acquis ce mois", x0 + 6, y - 20, { size: 7, color: gris }); txt(nb(acq), x0 + wc / 2 - 6, y - 20, { size: 7.2, droite: true });
    txt("Solde disponible", x0 + wc / 2 + 6, y - 20, { size: 7, color: gris }); txt(nb(solde), x0 + wc - 6, y - 20, { size: 7.2, droite: true, bold: true });
    txt(k === 0 ? "Solde après acquisition du mois, congés posés déduits." : "Solde au jour de la paie.", x0 + 6, y - 30, { size: 6, color: gris });
  }
  y -= 40;
  for (const a of r.alertes.filter((x) => /plafond d'exonération/.test(x))) { txt(a, M, y, { size: 6.5, color: gris, max: W }); y -= 9; }

  const pagesBulletin = pdf.getPageCount();

  // ── Page « Comprendre mon bulletin »
  if (o.explication) {
    const x = expliquerBulletin(r, { modePaiement: d.modePaiement, dateReglement: frDate(d.fin) });
    page = pdf.addPage([LP, H]);
    let yy = H - 46;
    txt("Comprendre mon bulletin", M, yy, { bold: true, size: 18, color: bleu });
    yy -= 16; txt(`${d.prenom} ${d.nom.toUpperCase()} · ${d.libellePeriode.replace(/ - rectificatif.*$/, "")} · explications en langage simple`, M, yy, { size: 9, color: gris, max: W - 90 });
    yy -= 26;
    page.drawRectangle({ x: M, y: yy - 30, width: W, height: 40, color: bleu });
    page.drawText(sûr("Ce mois-ci, vous recevez"), { x: M + 12, y: yy - 14, size: 11, font: N, color: rgb(1, 1, 1) });
    const sv = sûr(`${euros(x.netPaye)} EUR`); page.drawText(sv, { x: M + W - 12 - G.widthOfTextAtSize(sv, 18), y: yy - 17, size: 18, font: G, color: rgb(1, 1, 1) });
    yy -= 54;

    // Barre de répartition du brut
    txt(`Que devient votre salaire brut de ${euros(x.brut)} EUR ?`, M, yy, { bold: true, size: 10 });
    yy -= 22;
    const parts: [string, number, RGB][] = [["Versé sur votre compte", x.partNet, rgb(0.16, 0.5, 0.35)], ["Cotisations (protection sociale)", x.partCotisations, rgb(0.2, 0.4, 0.75)], ["Impôt sur le revenu", x.partImpot, rgb(0.85, 0.55, 0.15)], ["Autres (titres-restaurant, retenues…)", x.partAutres, rgb(0.6, 0.6, 0.62)]];
    const tot = parts.reduce((s, p) => s + p[1], 0) || 1;
    let xb = M;
    for (const [, v, coul] of parts) { const w = (v / tot) * W; if (w > 0) { page.drawRectangle({ x: xb, y: yy - 4, width: w, height: 16, color: coul }); if (w > 28) txt(`${nb(v)} %`, xb + w / 2, yy + 1, { size: 7.5, bold: true, centre: true, color: rgb(1, 1, 1) }); xb += w; } }
    yy -= 16;
    let xl = M;
    for (const [l, v, coul] of parts) { if (v <= 0) continue; page.drawRectangle({ x: xl, y: yy - 1, width: 8, height: 8, color: coul }); txt(`${l} (${nb(v)} %)`, xl + 11, yy, { size: 7 }); xl += N.widthOfTextAtSize(sûr(`${l} (${nb(v)} %)`), 7) + 24; }
    yy -= 24;

    // Étapes du brut au net
    txt("Du brut au net, en 5 étapes", M, yy, { bold: true, size: 10 }); yy -= 8;
    const couper = (s: string, max: number, size: number) => { const mots = sûr(s).split(" "); const out: string[] = []; let l = ""; for (const m of mots) { const e2 = l ? `${l} ${m}` : m; if (N.widthOfTextAtSize(e2, size) > max && l) { out.push(l); l = m; } else l = e2; } if (l) out.push(l); return out; };
    for (const et of x.etapes) {
      const ls = couper(et.texte, W - 150, 8);
      const h = 24 + ls.length * 10;
      cadre(M, yy - h, W, h, { fond: et.numero === 5 ? rgb(0.92, 0.97, 0.93) : undefined });
      page.drawCircle({ x: M + 14, y: yy - 13, size: 8, color: bleu });
      txt(String(et.numero), M + 14, yy - 16, { size: 8.5, bold: true, centre: true, color: rgb(1, 1, 1) });
      txt(et.titre, M + 30, yy - 15, { bold: true, size: 9 });
      txt(`${et.montant < 0 ? "- " : ""}${euros(Math.abs(et.montant))} EUR`, M + W - 10, yy - 15, { bold: true, size: 10, droite: true, color: et.montant < 0 ? rgb(0.65, 0.15, 0.15) : bleu });
      ls.forEach((l, k) => txt(l, M + 30, yy - 27 - k * 10, { size: 8, color: rgb(0.2, 0.2, 0.22) }));
      yy -= h + 6;
    }
    yy -= 14;

    // À quoi servent vos cotisations
    txt("À quoi servent les cotisations ?", M, yy, { bold: true, size: 10 }); yy -= 14;
    txt("Domaine", M + 4, yy, { bold: true, size: 7.5, color: gris }); txt("Vous", M + 180, yy, { bold: true, size: 7.5, droite: true, color: gris }); txt("Employeur", M + 250, yy, { bold: true, size: 7.5, droite: true, color: gris }); txt("À quoi ça sert", M + 266, yy, { bold: true, size: 7.5, color: gris });
    yy -= 4; hline(M, M + W, yy, 0.5); yy -= 10;
    for (const rq of x.risques) {
      const ls = couper(rq.aQuoiCaSert, W - 270, 7);
      txt(rq.risque, M + 4, yy, { bold: true, size: 7.8 });
      txt(rq.salarie ? euros(rq.salarie) : "-", M + 180, yy, { size: 7.8, droite: true }); txt(rq.employeur ? euros(rq.employeur) : "-", M + 250, yy, { size: 7.8, droite: true });
      ls.forEach((l, k) => txt(l, M + 266, yy - k * 8.5, { size: 7, color: gris }));
      yy -= Math.max(13, ls.length * 8.5 + 5);
      if (yy < 150) break;
    }
    yy -= 8;
    txt("Bon à savoir", M, yy, { bold: true, size: 10 }); yy -= 13;
    for (const b of x.bonASavoir) {
      const ls = couper(b, W - 14, 8);
      if (yy - ls.length * 10 < 60) break;
      txt("*", M + 2, yy, { size: 8, bold: true, color: bleu });
      ls.forEach((l, k) => txt(l, M + 12, yy - k * 10, { size: 8 }));
      yy -= ls.length * 10 + 3;
    }
  }

  // ── Pieds de page
  const pages = pdf.getPages();
  pages.forEach((p, k) => {
    page = p;
    if (k < pagesBulletin) {
      txt("Dans votre intérêt, conservez ce bulletin de paie sans limitation de durée. Pour la définition des termes employés, consultez service-public.fr (rubrique cotisations sociales).", M, 44, { size: 6.3, color: gris, max: W });
      txt("Bulletin établi à titre pédagogique (entreprise fictive) d'après les barèmes 2026 publiés : il ne constitue pas un document de paie opposable.", M, 35, { size: 6.3, color: gris, max: W });
    } else txt("Page explicative jointe au bulletin : elle ne le remplace pas. Simulation pédagogique, entreprise fictive.", M, 35, { size: 6.3, color: gris, max: W });
    txt(`Octopus SIRH · page ${k + 1}/${pages.length}`, M + W, 24, { size: 6.3, color: gris, droite: true });
  });
  await ajouterLogo(pdf, { hauteur: 40, marge: 30 });
  return pdf.save();
}
