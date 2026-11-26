import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { campagneRecette } from "@/lib/recette-db";
import { CAHIERS, STATUTS_RECETTE } from "@/lib/cahiers-recette";
import { genererXlsx, neutreTexte } from "@/lib/xlsx";
import { sûr } from "@/lib/bulletin-pdf";
import { ajouterLogo } from "@/lib/logo-pdf";

export const dynamic = "force-dynamic";

/** Procès-verbal de recette (PDF) ou résultats détaillés (Excel). RH uniquement. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  if (s.role !== "RH_ADMIN") return new Response("Accès refusé", { status: 403 });
  const id = Number((await params).id), d = Number.isInteger(id) ? await campagneRecette(await getDb(), id) : null;
  if (!d) return new Response("Campagne introuvable", { status: 404 });
  const res = new Map(d.resultats.map((r) => [`${r.cas}#${r.etape}`, r]));
  const lignes = CAHIERS.flatMap((c) => c.etapes.map((e, i) => { const r = res.get(`${c.code}#${i + 1}`); return { cas: c.code, module: c.module, titre: c.titre, etape: i + 1, action: e.action, attendu: e.attendu, statut: STATUTS_RECETTE[(r?.statut ?? "NT") as keyof typeof STATUTS_RECETTE], commentaire: r?.commentaire ?? "", testeur: r?.testeur ?? "" }; }));
  if (new URL(req.url).searchParams.get("format") === "xlsx") {
    const x = await genererXlsx(`Recette - ${d.campagne.nom}`, [{ nom: "Résultats", colonnes: [{ titre: "Cas", cle: "cas" }, { titre: "Module", cle: "module", largeur: 22 }, { titre: "Titre", cle: "titre", largeur: 34 }, { titre: "Étape", cle: "etape", format: "entier" }, { titre: "Action", cle: "action", largeur: 50 }, { titre: "Résultat attendu", cle: "attendu", largeur: 50 }, { titre: "Statut", cle: "statut" }, { titre: "Commentaire", cle: "commentaire", largeur: 40 }, { titre: "Testeur", cle: "testeur", largeur: 26 }],
      lignes: lignes.map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, typeof v === "string" ? neutreTexte(v) : v]))) }]);
    return new Response(Buffer.from(x), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="recette-${id}.xlsx"`, "Cache-Control": "private, no-store" } });
  }
  const pdf = await PDFDocument.create(); pdf.setTitle(sûr(`Procès-verbal de recette - ${d.campagne.nom}`)); pdf.setProducer("Octopus SIRH");
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, M = 40, bleu = rgb(0.1, 0.2, 0.45), gris = rgb(0.4, 0.4, 0.42);
  let page = pdf.addPage([W, H]), y = H - 50;
  const txt = (t: string, x: number, yy: number, o: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; max?: number } = {}) => {
    const f = o.bold ? G : N, size = o.size ?? 8.5; let v = sûr(t);
    if (o.max) { const orig = v; while (f.widthOfTextAtSize(v, size) > o.max && v.length > 4) v = v.slice(0, -2); if (v !== orig) v = v.trimEnd() + "..."; }
    page.drawText(v, { x, y: yy, size, font: f, color: o.color });
  };
  const y0 = d.synthese;
  txt("Procès-verbal de recette", M, y, { size: 18, bold: true, color: bleu }); y -= 20;
  txt(`${d.campagne.nom} · environnement ${d.campagne.environnement} · ${d.campagne.statut === "close" ? `close le ${d.campagne.closeLe?.toLocaleDateString("fr-FR")}` : "en cours"}`, M, y, { size: 9.5, color: gris }); y -= 16;
  txt(`Avancement ${y0.avancement} % · ${y0.ok} OK · ${y0.ko} KO · ${y0.nt} non testées · taux de réussite ${y0.reussite} %`, M, y, { size: 10, bold: true }); y -= 22;
  for (const x of y0.parCas) {
    if (y < 70) { page = pdf.addPage([W, H]); y = H - 50; }
    const coul = x.verdict === "OK" ? rgb(0.09, 0.45, 0.31) : x.verdict === "KO" ? rgb(0.7, 0.12, 0.12) : gris;
    txt(x.code, M, y, { bold: true }); txt(x.titre, M + 50, y, { max: 330 }); txt(`${x.ok} OK · ${x.ko} KO · ${x.nt} NT`, M + 390, y); txt(x.verdict, M + 480, y, { bold: true, color: coul }); y -= 13;
  }
  y -= 10;
  const kos = lignes.filter((l) => l.statut === "KO");
  if (y < 120) { page = pdf.addPage([W, H]); y = H - 50; }
  txt(kos.length ? "Anomalies constatées (KO)" : "Aucune anomalie constatée", M, y, { size: 12, bold: true, color: bleu }); y -= 16;
  for (const l of kos) {
    if (y < 70) { page = pdf.addPage([W, H]); y = H - 50; }
    txt(`${l.cas} étape ${l.etape} : ${l.action}`, M, y, { bold: true, max: W - 2 * M }); y -= 11;
    txt(`Attendu : ${l.attendu}`, M + 10, y, { max: W - 2 * M - 10, color: gris }); y -= 11;
    txt(`Constat : ${l.commentaire}`, M + 10, y, { max: W - 2 * M - 10 }); y -= 16;
  }
  if (y < 130) { page = pdf.addPage([W, H]); y = H - 50; }
  y -= 20;
  for (const [t, x] of [["MOA (recette utilisateur)", M], ["MOE (équipe de réalisation)", M + 180], ["Sponsor", M + 360]] as [string, number][]) { page.drawRectangle({ x, y: y - 60, width: 160, height: 70, borderColor: rgb(0.75, 0.78, 0.85), borderWidth: 0.8 }); txt(t, x + 6, y - 4, { bold: true, size: 8 }); txt("Nom, date et signature", x + 6, y - 16, { size: 7, color: gris }); }
  pdf.getPages().forEach((p, i, all) => { page = p; txt(`Octopus SIRH · Nereis (société fictive) · cahiers de recette · page ${i + 1}/${all.length}`, M, 24, { size: 6.5, color: gris }); });
  await ajouterLogo(pdf);
  return new Response(Buffer.from(await pdf.save()), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="pv-recette-${id}.pdf"`, "Cache-Control": "private, no-store" } });
}
