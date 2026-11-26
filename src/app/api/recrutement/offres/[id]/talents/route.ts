import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getDb } from "@/db";
import { journalAudit } from "@/db/schema";
import { getSession } from "@/lib/session";
import { talentsPourOffre } from "@/lib/ia-talents-db";
import { criteresDepuis } from "@/lib/ia-talents-params";
import { genererXlsx, neutreTexte } from "@/lib/xlsx";
import { sûr } from "@/lib/bulletin-pdf";
import { ajouterLogo } from "@/lib/logo-pdf";

export const dynamic = "force-dynamic";

/** Export des profils internes d'IA Talents (mêmes critères que l'écran) en PDF ou Excel. RH uniquement, journalisé. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non connecté", { status: 401 });
  if (s.role !== "RH_ADMIN") return new Response("Accès refusé", { status: 403 });
  const u = new URL(req.url).searchParams, id = Number((await params).id), db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const t = Number.isInteger(id) ? await talentsPourOffre(db, a, id, criteresDepuis(u), { journaliser: false }) : null;
  if (!t) return new Response("Offre introuvable", { status: 404 });
  const format = u.get("format") === "xlsx" ? "xlsx" : "pdf";
  await db.insert(journalAudit).values({ idUtilisateur: s.idUtilisateur, action: "ia_talents_export", objet: String(id), detail: { format, lignes: t.resultats.length } });
  const lignes = t.resultats.map((x, i) => ({ rang: i + 1, matricule: x.profil.id, nom: `${x.profil.prenom} ${x.profil.nom}`, poste: x.profil.poste, service: x.profil.service, score: x.score, communes: x.communes.join(", "), manquantes: x.manquantes.join(", "), raisons: x.raisons.join(" ; ") }));
  const nomFichier = `ia-talents-offre-${id}`;
  if (format === "xlsx") {
    const xlsx = await genererXlsx(`IA Talents - ${t.offre.intitule}`, [{
      nom: "Profils internes", colonnes: [{ titre: "Rang", cle: "rang", format: "entier" }, { titre: "Matricule", cle: "matricule", format: "entier" }, { titre: "Salarié", cle: "nom", largeur: 24 }, { titre: "Poste actuel", cle: "poste", largeur: 26 }, { titre: "Service", cle: "service" }, { titre: "Score /100", cle: "score", format: "entier" }, { titre: "Compétences détenues", cle: "communes", largeur: 40 }, { titre: "À acquérir", cle: "manquantes", largeur: 40 }, { titre: "Explication", cle: "raisons", largeur: 70 }],
      lignes: lignes.map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, typeof v === "string" ? neutreTexte(v) : v]))),
    }]);
    return new Response(Buffer.from(xlsx), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nomFichier}.xlsx"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  }
  const pdf = await PDFDocument.create(); pdf.setTitle(sûr(`IA Talents - ${t.offre.intitule}`)); pdf.setProducer("Octopus SIRH");
  const N = await pdf.embedFont(StandardFonts.Helvetica), G = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 841.89, H = 595.28, M = 32, bleu = rgb(0.1, 0.2, 0.45), gris = rgb(0.4, 0.4, 0.42);
  let page = pdf.addPage([W, H]), y = H - 44;
  const txt = (x: string, xx: number, yy: number, o: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; max?: number } = {}) => {
    const f = o.bold ? G : N, size = o.size ?? 8; let v = sûr(x);
    if (o.max) { const orig = v; while (f.widthOfTextAtSize(v, size) > o.max && v.length > 4) v = v.slice(0, -2); if (v !== orig) v = v.trimEnd() + "..."; }
    page.drawText(v, { x: xx, y: yy, size, font: f, color: o.color });
  };
  txt(`IA Talents · ${t.offre.intitule}`, M, y, { size: 15, bold: true, color: bleu }); y -= 16;
  txt(`Compétences recherchées : ${t.besoin.competences.join(", ") || "-"}`, M, y, { size: 8.5, color: gris, max: W - 2 * M }); y -= 12;
  txt(`${t.resultats.length} profil(s) interne(s) · meilleur score ${t.meilleurScore}/100 · export du ${new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}`, M, y, { size: 8.5, color: gris }); y -= 20;
  const cols: [string, number, number][] = [["#", M, 18], ["Salarié", M + 20, 110], ["Poste actuel", M + 132, 140], ["Score", M + 276, 34], ["Compétences détenues", M + 314, 170], ["À acquérir", M + 488, 140], ["Explication", M + 632, W - M - (M + 632)]];
  const entete = () => { page.drawRectangle({ x: M - 2, y: y - 4, width: W - 2 * M + 4, height: 14, color: rgb(0.9, 0.92, 0.97) }); for (const [l, x] of cols) txt(l, x, y, { bold: true, size: 7.5 }); y -= 14; };
  entete();
  for (const l of lignes.slice(0, 200)) {
    if (y < 50) { page = pdf.addPage([W, H]); y = H - 44; entete(); }
    const v = [String(l.rang), l.nom, `${l.poste} · ${l.service}`, String(l.score), l.communes, l.manquantes, l.raisons];
    cols.forEach(([, x, w], k) => txt(v[k], x, y, { size: 7.2, max: w - 4, bold: k === 3 }));
    y -= 11;
    page.drawLine({ start: { x: M - 2, y: y + 7 }, end: { x: W - M + 2, y: y + 7 }, thickness: 0.3, color: rgb(0.85, 0.85, 0.88) });
  }
  pdf.getPages().forEach((p, i, all) => { page = p; txt(`Aide à la décision : la RH reste seule décisionnaire. Octopus SIRH · Nereis (société fictive) · page ${i + 1}/${all.length}`, M, 24, { size: 6.5, color: gris }); });
  await ajouterLogo(pdf);
  return new Response(Buffer.from(await pdf.save()), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nomFichier}.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
