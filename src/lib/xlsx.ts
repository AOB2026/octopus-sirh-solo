import ExcelJS from "exceljs";

export type ColonneExport = { titre: string; cle: string; largeur?: number; format?: "texte" | "entier" | "decimal" | "euro" | "euro2" | "pourcent" };
export type FeuilleExport = { nom: string; colonnes: ColonneExport[]; lignes: Record<string, string | number | null>[] };

/** Neutralise l'injection de formule : une cellule texte ne doit jamais commencer par = + - @ tabulation ou retour chariot. */
export const neutreTexte = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

const FORMATS = { entier: "0", decimal: "#,##0.0", euro: '#,##0 "€"', euro2: '#,##0.00 "€"', pourcent: '0.0"%"' } as const;

export async function genererXlsx(titre: string, feuilles: FeuilleExport[]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Octopus SIRH"; wb.title = titre; wb.created = new Date();
  for (const f of feuilles) {
    const ws = wb.addWorksheet(f.nom.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = f.colonnes.map((c) => ({ header: c.titre, key: c.cle, width: c.largeur ?? Math.max(12, c.titre.length + 4) }));
    for (const l of f.lignes) {
      ws.addRow(Object.fromEntries(f.colonnes.map((c) => { const v = l[c.cle]; return [c.cle, typeof v === "string" ? neutreTexte(v) : v]; })));
    }
    f.colonnes.forEach((c, i) => { if (c.format && c.format !== "texte") ws.getColumn(i + 1).numFmt = FORMATS[c.format]; });
    const entete = ws.getRow(1);
    entete.font = { bold: true, color: { argb: "FFFFFFFF" } };
    entete.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F3A73" } };
    entete.alignment = { vertical: "middle" };
    if (f.lignes.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: f.colonnes.length } };
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
