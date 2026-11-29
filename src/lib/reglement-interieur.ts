import { ajouterLogo } from "./logo-pdf";
import { encartsSignature } from "./signature-image";
import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import type { Entreprise } from "./parametres";
import { frDate } from "./gta";

/**
 * Règlement intérieur (lot 47). Texte type d'une entreprise FICTIVE de la grande distribution (IDCC 2216), bâti sur le contenu
 * obligatoire de l'article L1321-1 et suivants du Code du travail. Il doit être adapté, soumis au CSE, communiqué à l'inspection du travail
 * et déposé au greffe du conseil de prud'hommes avant d'être applicable (art. L1321-4).
 * La signature électronique est SIMULÉE (aucune valeur juridique) : visuel, horodatage et empreinte SHA-256 du texte.
 */
export type Article = { titre: string; texte: string[] };
export const VERSION_RI = { numero: "2026-1", avisCse: "2026-01-12", entreeEnVigueur: "2026-03-01" };
export const PDG_DEFAUT = { nom: "Claire Morel", fonction: "Présidente-directrice générale" };

export const ARTICLES: Article[] = [
  { titre: "Article 1 - Objet et champ d'application", texte: [
    "Le présent règlement fixe les mesures d'application de la réglementation en matière de santé et de sécurité, les règles générales et permanentes relatives à la discipline, la nature et l'échelle des sanctions, ainsi que les garanties de procédure dont bénéficient les salariés (art. L1321-1 du Code du travail).",
    "Il s'applique à toutes les personnes travaillant dans l'entreprise, au siège, dans les magasins et entrepôts, y compris les intérimaires et stagiaires pour les règles d'hygiène et de sécurité." ] },
  { titre: "Article 2 - Horaires et présence", texte: [
    "Les salariés respectent les horaires de travail affichés ou communiqués par le planning, ainsi que l'enregistrement de leurs temps (badgeage) dans l'outil de gestion des temps.",
    "Toute absence doit être justifiée dans les 48 heures, sauf cas de force majeure. Les retards répétés non justifiés peuvent donner lieu à sanction." ] },
  { titre: "Article 3 - Santé et sécurité", texte: [
    "Chaque salarié prend soin de sa santé et de sa sécurité ainsi que de celles des autres personnes concernées par ses actes (art. L4122-1). Il respecte les consignes de sécurité, porte les équipements de protection individuelle fournis et signale toute situation dangereuse.",
    "Les consignes incendie et la liste des référents incendie et sauveteurs secouristes du travail sont affichées dans chaque site. La participation aux exercices d'évacuation est obligatoire.",
    "Il est interdit de pénétrer ou de demeurer dans l'établissement en état d'ivresse ou sous l'emprise de stupéfiants. Il est interdit de fumer et de vapoter dans les locaux de travail." ] },
  { titre: "Article 4 - Droit d'alerte et de retrait", texte: [
    "Tout salarié qui a un motif raisonnable de penser qu'une situation présente un danger grave et imminent pour sa vie ou sa santé en alerte immédiatement l'employeur et peut se retirer de cette situation (art. L4131-1). Aucune sanction ni retenue de salaire ne peut être prise à ce titre." ] },
  { titre: "Article 5 - Harcèlement moral, harcèlement sexuel et agissements sexistes", texte: [
    "Aucun salarié ne doit subir des agissements répétés de harcèlement moral (art. L1152-1), ni des faits de harcèlement sexuel (art. L1153-1), ni un agissement sexiste (art. L1142-2-1).",
    "Aucun salarié ne peut être sanctionné pour avoir subi, refusé de subir, témoigné de tels agissements ou les avoir relatés de bonne foi. Tout salarié auteur de tels agissements est passible d'une sanction disciplinaire.",
    "Les salariés peuvent alerter la direction des ressources humaines de façon confidentielle, notamment depuis l'espace « Santé et bien-être » du portail RH, ou s'adresser au référent harcèlement du CSE." ] },
  { titre: "Article 6 - Usage des outils et des données", texte: [
    "Le matériel, les outils informatiques et les accès confiés sont réservés à un usage professionnel ; un usage personnel raisonnable reste toléré. Les identifiants sont personnels et ne doivent pas être communiqués.",
    "Les données personnelles des clients et des salariés sont traitées dans le respect du RGPD et de la charte informatique annexée." ] },
  { titre: "Article 7 - Sanctions disciplinaires", texte: [
    "Selon la gravité de la faute, les sanctions sont : l'avertissement écrit ; la mise à pied disciplinaire de 1 à 5 jours ouvrés, sans rémunération ; la mutation disciplinaire ; la rétrogradation ; le licenciement pour faute simple, grave ou lourde.",
    "Les amendes et autres sanctions pécuniaires sont interdites (art. L1331-2)." ] },
  { titre: "Article 8 - Droits de la défense", texte: [
    "Toute sanction autre que l'avertissement est précédée d'une convocation à un entretien préalable, par lettre remise en main propre ou recommandée, indiquant l'objet, la date, l'heure et le lieu de l'entretien. Le salarié peut se faire assister par une personne de son choix appartenant au personnel (art. L1332-2).",
    "La sanction ne peut intervenir moins de deux jours ouvrables ni plus d'un mois après l'entretien. Aucun fait fautif ne peut donner lieu à des poursuites disciplinaires au-delà de deux mois à compter du jour où l'employeur en a eu connaissance (art. L1332-4)." ] },
  { titre: "Article 9 - Entrée en vigueur et publicité", texte: [
    `Le présent règlement (version ${VERSION_RI.numero}) a été soumis à l'avis du CSE le ${frDate(VERSION_RI.avisCse)}, communiqué à l'inspection du travail et déposé au greffe du conseil de prud'hommes. Il entre en vigueur le ${frDate(VERSION_RI.entreeEnVigueur)}.`,
    "Il est affiché dans chaque établissement et consultable à tout moment sur le portail RH. Toute modification suit la même procédure." ] },
];

const sûr = (s: string) => s.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[•●]/g, "*").replace(/[’‘]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7e¡-ÿœŒŸšŠžŽ€]/g, "?");

export function empreinteRi(e: Entreprise): string {
  return createHash("sha256").update(JSON.stringify({ e: e.nom, a: e.adresse, v: VERSION_RI, t: ARTICLES })).digest("hex");
}

/** `salarie` (lot 71) : exemplaire signé à la main par le salarié (« lu et pris connaissance »), bloc à gauche de celui du PDG. */
export async function genererReglementPdf(e: Entreprise, pdg: { nom: string; fonction: string }, telechargePar: string, le: Date, salarie?: { nom: string; fonction: string; le: Date; image?: string }): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(sûr(`Règlement intérieur - ${e.nom}`)); pdf.setProducer("Octopus SIRH"); pdf.setAuthor(sûr(e.nom));
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold), I = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const W = 595.28, H = 841.89, M = 60, L = W - 2 * M, bleu = rgb(0.1, 0.2, 0.45), gris = rgb(0.38, 0.38, 0.38);
  let page: PDFPage = pdf.addPage([W, H]); let y = H - 64;
  const coupe = (t: string, f = N, s = 10.5) => { const r: string[] = []; let c = ""; for (const m of sûr(t).split(/\s+/).filter(Boolean)) { const e2 = c ? `${c} ${m}` : m; if (f.widthOfTextAtSize(e2, s) > L && c) { r.push(c); c = m; } else c = e2; } if (c) r.push(c); return r; };
  const place = (h: number) => { if (y - h < 70) { page = pdf.addPage([W, H]); y = H - 64; } };
  page.drawText(sûr(e.nom), { x: M, y, size: 14, font: G, color: bleu }); y -= 15;
  page.drawText(sûr(e.adresse), { x: M, y, size: 9.5, font: N, color: gris }); y -= 8;
  page.drawLine({ start: { x: M, y }, end: { x: M + L, y }, thickness: 1, color: bleu }); y -= 42;
  const titre = "RÈGLEMENT INTÉRIEUR";
  page.drawText(sûr(titre), { x: (W - G.widthOfTextAtSize(sûr(titre), 20)) / 2, y, size: 20, font: G, color: bleu }); y -= 18;
  const st = `Version ${VERSION_RI.numero} - en vigueur depuis le ${frDate(VERSION_RI.entreeEnVigueur)} - convention collective IDCC 2216`;
  page.drawText(sûr(st), { x: (W - N.widthOfTextAtSize(sûr(st), 9.5)) / 2, y, size: 9.5, font: N, color: gris }); y -= 34;
  for (const a of ARTICLES) {
    place(40);
    page.drawText(sûr(a.titre), { x: M, y, size: 11.5, font: G, color: bleu }); y -= 17;
    for (const p of a.texte) { for (const l of coupe(p)) { place(15); page.drawText(l, { x: M, y, size: 10.5, font: N }); y -= 14.5; } y -= 6; }
    y -= 6;
  }
  // Bloc de signature électronique simulée : deux encarts de même largeur ; chaque texte est ajusté à la largeur de son
  // encart (retour à la ligne, puis points de suspension) pour ne jamais déborder sur l'encart voisin (lot 80).
  const enc = encartsSignature(M, L), bw = enc.droite.w, bx = enc.droite.x, bh = 136;
  place(bh + 30); y -= 10;
  const by = y - bh;
  const lignesAjustees = (t: string, f: PDFFont, s: number, max: number, n: number) => {
    const out: string[] = []; let c = "";
    for (const m of sûr(t).split(/\s+/).filter(Boolean)) { const e2 = c ? `${c} ${m}` : m; if (f.widthOfTextAtSize(e2, s) > max && c) { out.push(c); c = m; } else c = e2; }
    if (c) out.push(c);
    const r = out.slice(0, n);
    if (out.length > n || (r.length && f.widthOfTextAtSize(r[r.length - 1], s) > max)) { let d = r[r.length - 1]; while (d.length > 3 && f.widthOfTextAtSize(`${d}...`, s) > max) d = d.slice(0, -1); r[r.length - 1] = `${d.trimEnd()}...`; }
    return r;
  };
  /** Écrit un texte dans l'encart (x, largeur) à partir de yh ; renvoie la position sous le texte. */
  const ecrire = (t: string, x: number, w: number, yh: number, f: PDFFont, s: number, color = rgb(0, 0, 0), n = 1) => {
    for (const l of lignesAjustees(t, f, s, w - 20, n)) { page.drawText(l, { x: x + 10, y: yh, size: s, font: f, color }); yh -= s + 2.5; }
    return yh;
  };
  page.drawRectangle({ x: bx, y: by, width: bw, height: bh, borderColor: bleu, borderWidth: 0.8, color: rgb(0.96, 0.97, 1) });
  let yd = ecrire(`Fait à Paris, le ${frDate(VERSION_RI.entreeEnVigueur)}`, bx, bw, by + bh - 16, N, 9, gris);
  yd = ecrire(pdg.nom, bx, bw, yd - 2, G, 10.5, rgb(0, 0, 0), 2);
  ecrire(pdg.fonction, bx, bw, yd, N, 9, gris, 2);
  // paraphe tracé (visuel de signature), mis à l'échelle de l'encart
  const k = Math.min(1, (bw - 90) / 140);
  page.drawSvgPath("M0 0 C 12 -22, 22 18, 34 -4 S 54 -20, 62 2 C 70 18, 80 -16, 96 -2 S 120 10, 140 -8", { x: bx + 70, y: by + 56, scale: k, borderColor: rgb(0.08, 0.15, 0.5), borderWidth: 1.4 });
  const emp = empreinteRi(e);
  ecrire("Signé électroniquement (simulation)", bx, bw, by + 26, G, 8.5, bleu);
  ecrire(`Empreinte SHA-256 : ${emp.slice(0, 16)}...${emp.slice(-8)}`, bx, bw, by + 15, N, 7.5, gris);
  page.drawText(lignesAjustees("Sans valeur juridique - projet pédagogique", I, 7.5, bw - 20, 1)[0], { x: bx + 10, y: by + 5, size: 7.5, font: I, color: gris });
  if (salarie) {
    const sx = enc.gauche.x, sw = enc.gauche.w;
    page.drawRectangle({ x: sx, y: by, width: sw, height: bh, borderColor: bleu, borderWidth: 0.8, color: rgb(0.96, 0.97, 1) });
    let ys = ecrire("Le salarié, « lu et pris connaissance »", sx, sw, by + bh - 16, G, 9, bleu);
    ys = ecrire(salarie.nom, sx, sw, ys - 2, G, 10.5, rgb(0, 0, 0), 2);
    ys = ecrire(salarie.fonction, sx, sw, ys, N, 9, gris, 2);
    const img = salarie.image ? await pdf.embedPng(Buffer.from(salarie.image.split(",")[1], "base64")).catch(() => null) : null;
    if (img) { const h = Math.max(18, Math.min(36, ys - (by + 26))), kk = Math.min((sw - 20) / img.width, h / img.height); page.drawImage(img, { x: sx + 10, y: by + 26, width: img.width * kk, height: img.height * kk }); }
    ecrire(`Signé le ${salarie.le.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`, sx, sw, by + 15, N, 7.5, gris);
  }
  y = by - 20;
  const pied = `Exemplaire téléchargé par ${telechargePar} le ${le.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`;
  pdf.getPages().forEach((p, i, all) => {
    p.drawText(sûr(`${e.nom} - Règlement intérieur v${VERSION_RI.numero} - page ${i + 1}/${all.length}`), { x: M, y: 40, size: 8, font: N, color: gris });
    p.drawText(sûr(`${pied} - entreprise fictive`), { x: M, y: 29, size: 7.5, font: I, color: gris });
  });
  await ajouterLogo(pdf);
  return pdf.save();
}
