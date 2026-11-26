import { octetsLogo, RATIO_LOGO } from "./logo-pdf";
import PptxGenJS from "pptxgenjs";

/**
 * Exports PowerPoint (lot 62) : graphiques natifs (modifiables dans PowerPoint), chiffres clés, tableau par service.
 * Format 16:9, une idée par diapositive, couleurs de la charte Octopus.
 */
const BLEU = "1F3A73", BLEU2 = "3B6FD8", GRIS = "5B6475", CLAIR = "EEF3FB";
const PALETTE = ["1F3A73", "3B6FD8", "7FA7F0", "2E9E6B", "E0A030", "C2465B", "7A5CC2", "4BB3C6"];
const n1 = (x: number) => x.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
const eur = (x: number) => `${x.toLocaleString("fr-FR", { maximumFractionDigits: 0 })} €`;
type Kpi = { titre: string; valeur: string; detail?: string };
type Serie = { libelles: string[]; valeurs: number[]; nom: string };

const logoData = () => { const o = octetsLogo(); return o ? "image/png;base64," + Buffer.from(o).toString("base64") : null; };
function base(titre: string) {
  const p = new PptxGenJS();
  p.layout = "LAYOUT_WIDE"; p.author = "Octopus SIRH"; p.company = "Nereis"; p.title = titre;
  p.defineSlideMaster({ title: "OCTO", background: { color: "FFFFFF" }, objects: [
    { rect: { x: 0, y: 0, w: 13.33, h: 0.12, fill: { color: BLEU } } },
    { text: { text: "Nereis · Octopus SIRH · données fictives de démonstration", options: { x: 0.5, y: 7.05, w: 8, h: 0.3, fontSize: 9, color: GRIS, fontFace: "Calibri" } } },
    ...(logoData() ? [{ image: { x: 11.45, y: 0.25, w: 1.45, h: 1.45 / RATIO_LOGO, data: logoData()! } }] : []),
  ], slideNumber: { x: 12.4, y: 7.05, fontSize: 9, color: GRIS } });
  return p;
}
function couverture(p: PptxGenJS, titre: string, sousTitre: string) {
  const s = p.addSlide();
  s.background = { color: BLEU };
  s.addText(titre, { x: 0.8, y: 2.4, w: 11.7, h: 1.2, fontSize: 40, bold: true, color: "FFFFFF", fontFace: "Calibri" });
  s.addText(sousTitre, { x: 0.8, y: 3.6, w: 11.7, h: 0.6, fontSize: 18, color: "DCE6FA", fontFace: "Calibri" });
  s.addText("Octopus SIRH · Nereis", { x: 0.8, y: 6.4, w: 6, h: 0.4, fontSize: 14, color: "DCE6FA", bold: true });
  const l = logoData(); if (l) { s.addShape("roundRect", { x: 10.2, y: 0.5, w: 2.6, h: 1.6, fill: { color: "FFFFFF" }, rectRadius: 0.12, line: { color: "FFFFFF" } }); s.addImage({ data: l, x: 10.4, y: 0.62, w: 2.2, h: 2.2 / RATIO_LOGO }); }
}
function titreDiapo(s: PptxGenJS.Slide, t: string, sous?: string) {
  s.addText(t, { x: 0.5, y: 0.3, w: 10.7, h: 0.6, fontSize: 26, bold: true, color: BLEU, fontFace: "Calibri" });
  if (sous) s.addText(sous, { x: 0.5, y: 0.9, w: 10.7, h: 0.4, fontSize: 13, color: GRIS, fontFace: "Calibri" });
}
function kpis(p: PptxGenJS, t: string, l: Kpi[], sous?: string) {
  const s = p.addSlide({ masterName: "OCTO" }); titreDiapo(s, t, sous);
  const parLigne = l.length > 4 ? 4 : l.length, w = (12.3 - (parLigne - 1) * 0.3) / parLigne;
  l.forEach((k, i) => {
    const x = 0.5 + (i % parLigne) * (w + 0.3), y = 1.6 + Math.floor(i / parLigne) * 2.6;
    s.addShape(p.ShapeType.roundRect, { x, y, w, h: 2.3, fill: { color: CLAIR }, line: { color: CLAIR }, rectRadius: 0.12 });
    s.addText(k.titre, { x: x + 0.2, y: y + 0.15, w: w - 0.4, h: 0.45, fontSize: 14, color: GRIS, bold: true });
    s.addText(k.valeur, { x: x + 0.2, y: y + 0.65, w: w - 0.4, h: 0.9, fontSize: 34, color: BLEU, bold: true });
    if (k.detail) s.addText(k.detail, { x: x + 0.2, y: y + 1.55, w: w - 0.4, h: 0.6, fontSize: 11, color: GRIS });
  });
}
function graphique(p: PptxGenJS, t: string, type: "bar" | "line" | "doughnut", series: Serie[], o: { sous?: string; horizontal?: boolean; message?: string } = {}) {
  const s = p.addSlide({ masterName: "OCTO" }); titreDiapo(s, t, o.sous);
  const data = series.map((x) => ({ name: x.nom, labels: x.libelles, values: x.valeurs }));
  const commun = { x: 0.6, y: 1.5, w: o.message ? 8.6 : 12.1, h: 5.3, showLegend: series.length > 1 || type === "doughnut", legendPos: "r" as const, legendFontSize: 12,
    catAxisLabelFontSize: 11, valAxisLabelFontSize: 11, dataLabelFontSize: 11, chartColors: type === "doughnut" ? PALETTE : series.length > 1 ? [BLEU2, "C2465B"] : [BLEU2], showValue: type !== "line", dataLabelColor: type === "doughnut" ? "FFFFFF" : GRIS };
  if (type === "bar") s.addChart(p.ChartType.bar, data, { ...commun, barDir: o.horizontal ? "bar" : "col", barGapWidthPct: 60, valAxisMinVal: 0, valGridLine: { color: "E5E7EB", size: 0.5 } });
  else if (type === "line") s.addChart(p.ChartType.line, data, { ...commun, lineSize: 3, lineDataSymbolSize: 7, valGridLine: { color: "E5E7EB", size: 0.5 } });
  else s.addChart(p.ChartType.doughnut, data, { ...commun, holeSize: 55, showPercent: true, showValue: false });
  if (o.message) s.addText(o.message, { x: 9.5, y: 2.2, w: 3.3, h: 3, fontSize: 15, color: BLEU, valign: "middle", fontFace: "Calibri" });
}
function tableau(p: PptxGenJS, t: string, entetes: string[], lignes: (string | number)[][], sous?: string) {
  const s = p.addSlide({ masterName: "OCTO" }); titreDiapo(s, t, sous);
  const rows = [entetes.map((h) => ({ text: h, options: { bold: true, color: "FFFFFF", fill: { color: BLEU } } })), ...lignes.slice(0, 14).map((l, i) => l.map((c) => ({ text: String(c), options: { fill: { color: i % 2 ? "FFFFFF" : CLAIR } } })))];
  s.addTable(rows, { x: 0.5, y: 1.5, w: 12.3, fontSize: 12, color: "1F2937", border: { type: "solid", color: "D1D5DB", pt: 0.5 }, rowH: 0.36 });
}
const tampon = async (p: PptxGenJS) => Buffer.from((await p.write({ outputType: "nodebuffer" })) as ArrayBuffer);

/* ───────────── Tableau de bord direction ───────────── */
export type DonneesDirection = {
  ref: string; effectif: number; variationEffectif: number | null; turnover: number; entrees12: number; sorties12: number; absenteisme: number; joursAbsence: number;
  masseBrute: number; coutEmployeur: number; salaireMoyen: number; ageMoyen: number; ancienneteMoyenne: number;
  serie: { libelle: string; effectif: number; entrees: number; sorties: number; absenteisme: number; masse: number }[];
  parContrat: { cle: string; n: number }[]; parService: { cle: string; n: number; masse: number; age: number; anciennete: number; absenteisme: number; departs: number }[];
};
export async function pptxDirection(d: DonneesDirection, perimetre: string): Promise<Buffer> {
  const date = d.ref.split("-").reverse().join("/");
  const p = base("Tableau de bord direction");
  couverture(p, "Tableau de bord direction", `Indicateurs RH sur 12 mois glissants au ${date} · ${perimetre}`);
  kpis(p, "Chiffres clés", [
    { titre: "Effectif actif", valeur: String(d.effectif), detail: d.variationEffectif === null ? undefined : `${d.variationEffectif > 0 ? "+" : ""}${n1(d.variationEffectif)} % sur un an` },
    { titre: "Turnover", valeur: `${n1(d.turnover)} %`, detail: `${d.entrees12} entrées, ${d.sorties12} sorties` },
    { titre: "Absentéisme", valeur: `${n1(d.absenteisme)} %`, detail: `${n1(d.joursAbsence)} jours ouvrés` },
    { titre: "Masse salariale brute", valeur: eur(d.masseBrute), detail: `par mois · coût employeur ${eur(d.coutEmployeur)}` },
    { titre: "Salaire moyen", valeur: eur(d.salaireMoyen) }, { titre: "Âge moyen", valeur: `${n1(d.ageMoyen)} ans` }, { titre: "Ancienneté moyenne", valeur: `${n1(d.ancienneteMoyenne)} ans` },
  ], `Au ${date}`);
  const mois = d.serie.map((x) => x.libelle);
  graphique(p, "Évolution de l'effectif", "bar", [{ nom: "Effectif", libelles: mois, valeurs: d.serie.map((x) => x.effectif) }], { sous: "Effectif en fin de mois, 12 derniers mois", message: `${d.effectif} personnes actives${d.variationEffectif === null ? "" : `, ${d.variationEffectif > 0 ? "+" : ""}${n1(d.variationEffectif)} % sur un an`}.` });
  graphique(p, "Entrées et sorties", "bar", [{ nom: "Entrées", libelles: mois, valeurs: d.serie.map((x) => x.entrees) }, { nom: "Sorties", libelles: mois, valeurs: d.serie.map((x) => x.sorties) }], { sous: "Par mois", message: `Turnover de ${n1(d.turnover)} % sur 12 mois.` });
  graphique(p, "Masse salariale brute mensuelle", "line", [{ nom: "Masse brute (€)", libelles: mois, valeurs: d.serie.map((x) => x.masse) }], { sous: "Estimation à partir des salaires de base et du temps de travail", message: `${eur(d.masseBrute)} par mois actuellement.` });
  graphique(p, "Absentéisme", "line", [{ nom: "Taux (%)", libelles: mois, valeurs: d.serie.map((x) => x.absenteisme) }], { sous: "Maladie, absences sans solde et autres (hors congés payés et RTT)", message: `${n1(d.absenteisme)} % sur 12 mois${d.absenteisme > 5 ? " : au-dessus du seuil de 5 %." : "."}` });
  graphique(p, "Répartition par type de contrat", "doughnut", [{ nom: "Contrats", libelles: d.parContrat.map((x) => x.cle), valeurs: d.parContrat.map((x) => x.n) }], { sous: "Effectif actif" });
  graphique(p, "Effectif par service", "bar", [{ nom: "Effectif", libelles: d.parService.map((x) => x.cle), valeurs: d.parService.map((x) => x.n) }], { horizontal: true });
  tableau(p, "Indicateurs par service", ["Service", "Effectif", "Masse brute / mois", "Âge moyen", "Ancienneté", "Absentéisme", "Départs"],
    d.parService.map((g) => [g.cle, g.n, eur(g.masse), `${n1(g.age)} ans`, `${n1(g.anciennete)} ans`, `${n1(g.absenteisme)} %`, g.departs]));
  return tampon(p);
}

/* ───────────── Tableau de bord des effectifs ───────────── */
export type DonneesEffectifs = {
  total: number; precaires: number; tauxPrecaires: number; ageMoyen: number;
  parContrat: { cle: string; n: number }[]; parService: { cle: string; n: number }[]; pyramide: { cle: string; n: number }[];
  ancienneteParService: { cle: string; n: number; moyenneAnnees: number }[];
};
export async function pptxEffectifs(d: DonneesEffectifs, ref: string): Promise<Buffer> {
  const date = ref.split("-").reverse().join("/");
  const p = base("Tableau de bord des effectifs");
  couverture(p, "Tableau de bord des effectifs", `Personnes en poste au ${date}`);
  kpis(p, "Chiffres clés", [
    { titre: "Effectif", valeur: String(d.total), detail: "personnes en poste (freelances compris)" },
    { titre: "Contrats précaires", valeur: `${n1(d.tauxPrecaires)} %`, detail: `${d.precaires} CDD, stages et alternances` },
    { titre: "Âge moyen", valeur: `${n1(d.ageMoyen)} ans` },
    { titre: "Services", valeur: String(d.parService.length) },
  ], `Au ${date}`);
  graphique(p, "Répartition par type de contrat", "doughnut", [{ nom: "Contrats", libelles: d.parContrat.map((x) => x.cle), valeurs: d.parContrat.map((x) => x.n) }], { message: `${n1(d.tauxPrecaires)} % de contrats précaires.` });
  graphique(p, "Pyramide des âges", "bar", [{ nom: "Personnes", libelles: d.pyramide.map((x) => x.cle), valeurs: d.pyramide.map((x) => x.n) }], { sous: "Par tranche de 5 ans", message: `Âge moyen : ${n1(d.ageMoyen)} ans.` });
  graphique(p, "Effectif par service", "bar", [{ nom: "Effectif", libelles: d.parService.map((x) => x.cle), valeurs: d.parService.map((x) => x.n) }], { horizontal: true });
  graphique(p, "Ancienneté moyenne par service", "bar", [{ nom: "Années", libelles: d.ancienneteParService.map((x) => x.cle), valeurs: d.ancienneteParService.map((x) => x.moyenneAnnees) }], { horizontal: true, sous: "En années" });
  return tampon(p);
}
