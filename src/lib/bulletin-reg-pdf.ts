import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Entreprise } from "./parametres";
import type { EntreprisePaie } from "./paie-reg-db";
import type { ResultatReg } from "./paie-reglementaire";
import { LIBELLE_CATEGORIE, type Categorie } from "./paie-reglementaire";
import { frDate, ancienneteEnMois } from "./gta";
import { euros, sûr } from "./bulletin-pdf";
import { formaterNir, masquerIban } from "./paie-admin";
import { COULEUR, type CalendrierPaie } from "./calendrier-paie";

export type DonneesBulletinReg = {
  libellePeriode: string; debut: string; fin: string;
  idCollaborateur: number; prenom: string; nom: string; poste: string; classification: string; typeContrat: string; service: string; dateEmbauche: string;
  categorie: Categorie; tauxTemps: number; numeroSecu: string; iban: string; modePaiement: "virement" | "cheque";
  resultat: ResultatReg;
  calendrier?: CalendrierPaie;
};

const ORDRE_RISQUES = ["Santé", "Accidents du travail", "Retraite", "Famille", "Chômage", "Prévoyance", "Autres contributions", "Autres", "CSG / CRDS"];
const nb = (n: number | null) => (n === null ? "" : String(Math.round(n * 100) / 100).replace(".", ","));
const sgn = (n: number) => (n < 0 ? `- ${euros(Math.abs(n))}` : euros(n));

/** Bulletin de paie détaillé (moteur réglementaire) : employeur, salarié, rémunération, cotisations par risque, net, cumuls, mentions légales. */
export async function genererBulletinRegPdf(d: DonneesBulletinReg, e: Entreprise, ep: EntreprisePaie): Promise<Uint8Array> {
  const r = d.resultat, t = r.totaux;
  const pdf = await PDFDocument.create();
  pdf.setTitle(sûr(`Bulletin de paie ${d.libellePeriode} - ${d.prenom} ${d.nom}`)); pdf.setProducer("Octopus SIRH"); pdf.setSubject("Bulletin de paie (simulation pédagogique)");
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold);
  const bleu = rgb(0.1, 0.2, 0.45), gris = rgb(0.4, 0.4, 0.4), clair = rgb(0.9, 0.92, 0.97);
  const M = 36, W = 595.28 - 2 * M, H = 841.89, BAS = 62;
  let page: PDFPage = pdf.addPage([595.28, H]);
  let y = H - 44;

  const txt = (s: string, x: number, yy: number, o: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; droite?: boolean; max?: number } = {}) => {
    const f: PDFFont = o.bold ? G : N, size = o.size ?? 8.5; let v = sûr(s);
    if (o.max) { while (f.widthOfTextAtSize(v, size) > o.max && v.length > 4) v = v.slice(0, -2); if (v !== sûr(s)) v = v.trimEnd() + "..."; }
    page.drawText(v, { x: o.droite ? x - f.widthOfTextAtSize(v, size) : x, y: yy, size, font: f, color: o.color });
  };
  const trait = (yy: number, ep2 = 0.3, c = rgb(0.85, 0.85, 0.88)) => page.drawLine({ start: { x: M, y: yy }, end: { x: M + W, y: yy }, thickness: ep2, color: c });
  const enteteSuite = () => {
    txt(`Bulletin de paie ${d.libellePeriode} - ${d.prenom} ${d.nom.toUpperCase()} (suite)`, M, H - 40, { bold: true, color: bleu, size: 10 });
    trait(H - 46, 0.8, bleu); y = H - 64;
  };
  const besoin = (h: number) => { if (y - h < BAS) { page = pdf.addPage([595.28, H]); enteteSuite(); } };

  // ── En-tête employeur / titre
  txt(e.nom, M, y, { size: 13, bold: true, color: bleu, max: 300 }); txt("BULLETIN DE PAIE", M + W, y, { size: 13, bold: true, droite: true });
  y -= 12; txt(e.adresse, M, y, { size: 8, color: gris, max: 300 }); txt(`Période : ${d.libellePeriode}`, M + W, y, { size: 9, bold: true, droite: true });
  y -= 11; txt(`SIRET ${ep.siret} · APE ${ep.ape}`, M, y, { size: 7.5, color: gris, max: 330 }); txt(`du ${frDate(d.debut)} au ${frDate(d.fin)}`, M + W, y, { size: 8.5, droite: true });
  y -= 10; txt(`N° URSSAF ${ep.urssaf}`, M, y, { size: 7.5, color: gris }); txt("Paiement : fin de mois", M + W, y, { size: 8.5, droite: true });
  y -= 10; txt(`Convention collective : ${ep.convention} (IDCC ${ep.idcc})`, M, y, { size: 7.5, color: gris, max: 330 });
  y -= 7; trait(y, 1, bleu);

  // ── Bloc salarié
  y -= 12;
  const hb = 58;
  page.drawRectangle({ x: M, y: y - hb + 8, width: W, height: hb, borderColor: rgb(0.75, 0.78, 0.85), borderWidth: 0.8 });
  const g = (l: string, v: string, x: number, yy: number, max = 170) => { txt(l, x, yy, { size: 7, color: gris }); txt(v, x, yy - 10, { bold: true, size: 8.5, max }); };
  const masque = (s: string) => s.replace(/•/g, "*");
  g("Salarié", `${d.prenom} ${d.nom.toUpperCase()}`, M + 8, y - 2); g("Matricule", String(d.idCollaborateur), M + 190, y - 2, 80); g("N° de Sécurité sociale", d.numeroSecu ? formaterNir(d.numeroSecu) : "non renseigné", M + 300, y - 2);
  g("Emploi", d.poste, M + 8, y - 28); g("Statut · classification", `${LIBELLE_CATEGORIE[d.categorie]} · ${d.classification}`, M + 190, y - 28, 105);
  g("Entrée · ancienneté", `${frDate(d.dateEmbauche)} · ${Math.floor(ancienneteEnMois(d.dateEmbauche, d.fin) / 12)} an(s)`, M + 300, y - 28, 110);
  g("Contrat · temps de travail", `${d.typeContrat} · ${Math.round(d.tauxTemps * 100)} %`, M + 420, y - 28, 100); g("Service", d.service, M + 420, y - 2, 100);
  y -= hb + 6;

  // ── Rémunération
  const th = (titre: string, cols: [string, number][]) => {
    besoin(40);
    page.drawRectangle({ x: M, y: y - 4, width: W, height: 15, color: clair });
    txt(titre, M + 5, y, { bold: true, size: 8 });
    for (const [c, x] of cols) txt(c, x, y, { bold: true, size: 7.5, droite: true });
    y -= 15;
  };
  th("Rémunération", [["Nombre / base", M + 285], ["Taux", M + 340], ["À payer", M + 425], ["À déduire", M + W - 5]]);
  const lig = (s: string, o: { color?: ReturnType<typeof rgb>; bold?: boolean } = {}) => { besoin(14); txt(s, M + 5, y, { size: 8, color: o.color, bold: o.bold, max: 255 }); };
  for (const l of r.remuneration) {
    besoin(13); lig(l.libelle);
    if (l.quantite !== null) txt(nb(l.quantite), M + 285, y, { size: 8, droite: true });
    if (l.taux !== null) txt(nb(l.taux), M + 340, y, { size: 8, droite: true });
    if (l.montant >= 0) txt(euros(l.montant), M + 425, y, { size: 8, droite: true }); else txt(euros(Math.abs(l.montant)), M + W - 5, y, { size: 8, droite: true });
    y -= 12; trait(y + 8);
  }
  besoin(16); txt("SALAIRE BRUT", M + 5, y, { bold: true, size: 9 }); txt(euros(t.brut), M + 425, y, { bold: true, size: 9, droite: true }); y -= 16;

  // ── Cotisations
  const X = { base: M + 235, ts: M + 278, ms: M + 332, tp: M + 388, mp: M + W - 5 };
  th("Cotisations et contributions sociales", [["Base", X.base], ["Taux sal.", X.ts], ["Part sal.", X.ms], ["Taux pat.", X.tp], ["Part pat.", X.mp]]);
  const groupes = [...new Set(r.cotisations.map((c) => c.risque))].sort((a, b) => (ORDRE_RISQUES.indexOf(a) + 100) % 100 - (ORDRE_RISQUES.indexOf(b) + 100) % 100);
  for (const gp of groupes) {
    const ls = r.cotisations.filter((c) => c.risque === gp);
    besoin(26); txt(gp.toUpperCase(), M + 5, y, { bold: true, size: 7, color: bleu }); y -= 10;
    for (const c of ls) {
      besoin(12);
      txt(c.libelle, M + 9, y, { size: 7.5, max: 215 });
      const base = c.baseSal > 0 ? c.baseSal : c.basePat;
      if (base > 0) txt(euros(base), X.base, y, { size: 7.5, droite: true });
      if (c.tauxSal > 0) { txt(nb(c.tauxSal), X.ts, y, { size: 7.5, droite: true }); txt(euros(c.montantSal), X.ms, y, { size: 7.5, droite: true }); }
      else if (c.montantSal > 0) txt(euros(c.montantSal), X.ms, y, { size: 7.5, droite: true });
      if (c.tauxPat > 0) { txt(nb(c.tauxPat), X.tp, y, { size: 7.5, droite: true }); txt(euros(c.montantPat), X.mp, y, { size: 7.5, droite: true }); }
      else if (c.montantPat > 0) txt(euros(c.montantPat), X.mp, y, { size: 7.5, droite: true });
      y -= 10.5;
    }
  }
  if (t.reductionHsSalariale > 0) { besoin(12); txt("Réduction de cotisations salariales sur heures supplémentaires", M + 9, y, { size: 7.5, max: 215 }); txt(sgn(-t.reductionHsSalariale), X.ms, y, { size: 7.5, droite: true }); y -= 10.5; }
  if (t.reductionRgdu !== 0) { besoin(12); txt(`${t.reductionRgdu < 0 ? "Régularisation de la réduction générale (reprise)" : "Réduction générale dégressive unique"} (coefficient ${nb(t.coefficientRgdu)})`, M + 9, y, { size: 7.5, max: 215 }); txt(sgn(-t.reductionRgdu), X.mp, y, { size: 7.5, droite: true }); y -= 10.5; }
  if (t.deductionHsPatronale > 0) { besoin(12); txt("Déduction forfaitaire patronale sur heures supplémentaires", M + 9, y, { size: 7.5, max: 215 }); txt(sgn(-t.deductionHsPatronale), X.mp, y, { size: 7.5, droite: true }); y -= 10.5; }
  besoin(18); trait(y + 7, 0.6, bleu);
  txt("TOTAL DES COTISATIONS ET CONTRIBUTIONS", M + 5, y, { bold: true, size: 8 }); txt(euros(t.cotisationsSalariales), X.ms, y, { bold: true, size: 8, droite: true }); txt(euros(t.cotisationsPatronales), X.mp, y, { bold: true, size: 8, droite: true });
  y -= 16;

  // ── Net
  th("Du brut au net", [["Montant", M + W - 5]]);
  const net = (s: string, v: string, o: { bold?: boolean; info?: boolean } = {}) => { besoin(13); txt(s, M + 5, y, { size: 8, bold: o.bold, color: o.info ? gris : undefined, max: 360 }); txt(v, M + W - 5, y, { size: 8, bold: o.bold, droite: true, color: o.info ? gris : undefined }); y -= 12; };
  net("Salaire brut", euros(t.brut));
  net("Total des cotisations et contributions salariales", sgn(-t.cotisationsSalariales));
  const an = r.remuneration.filter((l) => /avantage en nature/.test(l.libelle)).reduce((a, l) => a + l.montant, 0);
  if (an > 0) net("Avantages en nature (non versés en espèces)", sgn(-an));
  for (const l of r.netLignes.filter((x) => x.moment === "avant_impot")) net(l.libelle + (l.quantite && l.taux ? ` (${nb(l.quantite)} x ${euros(l.taux)})` : ""), sgn(l.montant));
  net("NET À PAYER AVANT IMPÔT SUR LE REVENU", euros(t.netAvantImpot), { bold: true });
  net(`Impôt sur le revenu prélevé à la source (${t.modePas === "aucun" ? "aucun" : `taux ${nb(t.tauxPas)} %${t.modePas === "neutre" ? " - neutre" : t.modePas === "individualise" ? " - individualisé" : ""}`}, base ${euros(t.netImposable)})`, sgn(-t.pas));
  for (const l of r.netLignes.filter((x) => x.moment === "apres_impot")) net(l.libelle, sgn(l.montant));
  besoin(52); y -= 14;
  page.drawRectangle({ x: M, y: y - 8, width: W, height: 26, color: bleu });
  page.drawText("NET À PAYER", { x: M + 10, y: y + 1, size: 12, font: G, color: rgb(1, 1, 1) });
  const sn = sûr(`${euros(t.netAPayer)} EUR`); page.drawText(sn, { x: M + W - 10 - G.widthOfTextAtSize(sn, 13), y: y + 1, size: 13, font: G, color: rgb(1, 1, 1) });
  y -= 22;
  txt(`Paiement par ${d.modePaiement === "cheque" ? "chèque" : `virement${d.iban ? ` sur le compte ${masque(masquerIban(d.iban))}` : ""}`}.`, M, y, { size: 7.5, color: gris }); y -= 13;

  // ── Informations
  besoin(80);
  const col2 = M + W / 2 + 6;
  const y0 = y;
  txt("Informations", M, y, { bold: true, size: 8, color: bleu }); y -= 11;
  const inf = (s: string, v: string, x: number, yy: number) => { txt(s, x, yy, { size: 7.5, color: gris }); txt(v, x + W / 2 - 12, yy, { size: 7.5, droite: true }); };
  inf("Net imposable du mois", euros(t.netImposable), M, y); inf("Montant net social", euros(t.netSocial), M, y - 10.5);
  inf("Heures rémunérées du mois", nb(t.heures), M, y - 21); inf("Plafond de la Sécurité sociale du mois", euros(t.plafondEffectif), M, y - 31.5);
  txt("Charge employeur et compteurs", col2, y0, { bold: true, size: 8, color: bleu });
  inf("Coût total employeur", euros(t.coutEmployeur), col2, y); inf("Cotisations patronales (après réductions)", euros(t.cotisationsPatronales), col2, y - 10.5);
  inf("Titres-restaurant, part employeur", `${euros(t.partEmployeurTickets)} (${t.ticketsNombre} titres)`, col2, y - 21); inf("Congés payés / RTT restants", `${nb(r.compteurs.soldeCp)} j / ${nb(r.compteurs.soldeRtt)} j${(r.compteurs.cpAcquis ?? 0) > 0 ? ` (+${nb(r.compteurs.cpAcquis ?? 0)}${(r.compteurs.rttAcquis ?? 0) > 0 ? ` / +${nb(r.compteurs.rttAcquis ?? 0)}` : ""} acquis)` : ""}`, col2, y - 31.5);
  y -= 46;

  // ── Calendrier du mois (lot 33) : catégories génériques seulement, jamais de motif médical
  const cal = d.calendrier;
  if (cal && cal.affiche) {
    besoin(70);
    txt("Calendrier du mois", M, y, { bold: true, size: 8, color: bleu }); y -= 6;
    const n = cal.jours.length, cw = W / n, hx = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
    cal.jours.forEach((j, i) => {
      const x = M + i * cw;
      txt(String(j.jour), x + cw / 2 - N.widthOfTextAtSize(String(j.jour), 6) / 2, y - 8, { size: 6, color: gris });
      txt(j.lettre, x + cw / 2 - N.widthOfTextAtSize(j.lettre, 6) / 2, y - 15, { size: 6, color: gris });
      const yb = y - 34;
      if (j.demi) {
        page.drawRectangle({ x: x + 0.5, y: yb + 8, width: cw - 1, height: 8, color: hx(COULEUR[j.demi.matin]) });
        page.drawRectangle({ x: x + 0.5, y: yb, width: cw - 1, height: 8, color: hx(COULEUR[j.demi.apresMidi]) });
        for (const [c2, yy] of [[j.demi.matin, yb + 10], [j.demi.apresMidi, yb + 2]] as [string, number][]) txt(c2, x + cw / 2 - N.widthOfTextAtSize(c2, 4.5) / 2, yy, { size: 4.5 });
      } else {
        page.drawRectangle({ x: x + 0.5, y: yb, width: cw - 1, height: 16, color: hx(COULEUR[j.code]), borderColor: rgb(0.8, 0.8, 0.82), borderWidth: 0.3 });
        const lib = j.heuresAbsence ? `${j.code}*` : j.code, sz = lib.length > 3 ? 4.5 : 5.5;
        txt(lib, x + cw / 2 - G.widthOfTextAtSize(lib, sz) / 2, yb + 5.5, { size: sz, bold: true });
      }
    });
    y -= 44;
    const items = ["Légende :", ...cal.legende.map((l) => `${l.code} : ${l.libelle}`), ...(cal.jours.some((j) => j.heuresAbsence) ? ["* : absence de quelques heures"] : []), ...(cal.jours.some((j) => j.demi) ? ["case partagée : matin en haut, après-midi en bas"] : [])];
    let ligne = "";
    for (const it of items) {
      const essai = ligne ? `${ligne}${ligne === "Légende :" ? " " : "  ·  "}${it}` : it;
      if (N.widthOfTextAtSize(sûr(essai), 6.5) > W && ligne) { txt(ligne, M, y, { size: 6.5, color: gris }); y -= 9; ligne = it; } else ligne = essai;
    }
    if (ligne) { txt(ligne, M, y, { size: 6.5, color: gris }); y -= 14; }
  }

  // ── Cumuls annuels
  besoin(46);
  th(`Cumuls annuels ${d.fin.slice(0, 4)}`, [["Brut", M + 120], ["Net imposable", M + 240], ["Impôt prélevé", M + 360], ["Heures", M + 440], ["Net payé", M + W - 5]]);
  const c = r.cumuls;
  txt("Depuis le 1er janvier", M + 5, y, { size: 8 }); for (const [v, x] of [[euros(c.brut), M + 120], [euros(c.netImposable), M + 240], [euros(c.pas), M + 360], [nb(c.heures), M + 440], [euros(c.netAPayer), M + W - 5]] as [string, number][]) txt(v, x, y, { size: 8, droite: true });
  y -= 14;

  for (const a of r.alertes.filter((x) => /plafond d'exonération/.test(x))) { besoin(12); txt(a, M, y, { size: 7, color: gris }); y -= 10; }

  // ── Pieds de page sur toutes les pages
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    txt("Dans votre intérêt, conservez ce bulletin de paie sans limitation de durée.", M, 48, { size: 7, color: gris });
    txt("Bulletin établi à titre pédagogique (entreprise fictive) d'après les barèmes 2026 publiés : il ne constitue pas un document de paie opposable.", M, 39, { size: 6.5, color: gris });
    txt(`Document généré par Octopus SIRH · page ${i + 1}/${pages.length}`, M + W, 30, { size: 6.5, color: gris, droite: true });
  });
  return pdf.save();
}
