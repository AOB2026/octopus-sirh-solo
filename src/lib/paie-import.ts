/** Import en masse des variables de paie (lot 32) : lecture d'un fichier CSV rempli par les gestionnaires. Fonctions pures. */
import Papa from "papaparse";

export const COLONNES_IMPORT = ["matricule", "nom", "prenom", "hs25", "hs50", "hc10", "hc25", "absence_non_remuneree", "prime_libelle", "prime_montant", "frais_libelle", "frais_montant"] as const;
export type LigneImport = {
  ligne: number; matricule: number;
  hs25: number | null; hs50: number | null; hc10: number | null; hc25: number | null; absNonRem: number | null; // null = cellule vide : la valeur déjà saisie est conservée
  prime: { libelle: string; montant: number } | null; frais: { libelle: string; montant: number } | null;
};
const ALIAS: Record<string, string> = {
  matricule: "matricule", id: "matricule", id_collaborateur: "matricule", nom: "nom", prenom: "prenom",
  hs25: "hs25", "heures_sup_25": "hs25", hs50: "hs50", "heures_sup_50": "hs50", hc10: "hc10", hc25: "hc25",
  absence_non_remuneree: "abs", abs_non_rem: "abs", absence: "abs",
  prime_libelle: "primeLib", prime_montant: "primeMt", prime: "primeMt", frais_libelle: "fraisLib", frais_montant: "fraisMt", frais: "fraisMt",
};
const norme = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const nombre = (s: string): number | null | "erreur" => {
  const t = s.trim().replace(/\s/g, "").replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && /^\d+(\.\d+)?$/.test(t) ? n : "erreur";
};

export function lireImportVariables(texte: string): { lignes: LigneImport[]; erreurs: string[] } {
  const erreurs: string[] = [], lignes: LigneImport[] = [];
  const brut = texte.replace(/^﻿/, "");
  if (!brut.trim()) return { lignes, erreurs: ["Le fichier est vide."] };
  const lu = Papa.parse<string[]>(brut, { skipEmptyLines: "greedy" });
  const tab = lu.data;
  if (tab.length < 2) return { lignes, erreurs: ["Le fichier ne contient aucune ligne de données sous la ligne de titres."] };
  const titres = tab[0].map((t) => ALIAS[norme(t)] ?? null);
  if (!titres.includes("matricule")) return { lignes, erreurs: ["Colonne « matricule » introuvable : utilisez le modèle proposé au téléchargement."] };
  const inconnues = tab[0].filter((t, i) => titres[i] === null && t.trim());
  if (inconnues.length) erreurs.push(`Colonne${inconnues.length > 1 ? "s" : ""} non reconnue${inconnues.length > 1 ? "s" : ""} : ${inconnues.join(", ")}.`);
  if (tab.length > 2001) return { lignes, erreurs: ["Fichier trop long (2 000 lignes au maximum)."] };
  const vus = new Set<number>();
  for (let i = 1; i < tab.length; i++) {
    const c = (k: string) => { const j = titres.indexOf(k); return j < 0 ? "" : String(tab[i][j] ?? "").trim(); };
    const n = i + 1;
    const mat = Number(c("matricule"));
    if (!c("matricule") || !Number.isInteger(mat) || mat <= 0) { erreurs.push(`Ligne ${n} : matricule absent ou invalide.`); continue; }
    if (vus.has(mat)) { erreurs.push(`Ligne ${n} : le matricule ${mat} apparaît plusieurs fois.`); continue; }
    vus.add(mat);
    const val: Record<string, number | null> = {};
    let ko = false;
    for (const k of ["hs25", "hs50", "hc10", "hc25", "abs", "primeMt", "fraisMt"]) {
      const v = nombre(c(k));
      if (v === "erreur") { erreurs.push(`Ligne ${n} (matricule ${mat}) : valeur illisible dans la colonne ${k === "abs" ? "absence_non_remuneree" : k === "primeMt" ? "prime_montant" : k === "fraisMt" ? "frais_montant" : k} (« ${c(k)} »).`); ko = true; } else val[k] = v;
    }
    if (ko) continue;
    const element = (mt: number | null, lib: string, defaut: string, nom: string) => {
      if (!mt) { if (lib && mt === null) erreurs.push(`Ligne ${n} (matricule ${mat}) : ${nom} avec un libellé mais sans montant.`); return null; }
      return { libelle: (lib || defaut).slice(0, 80), montant: mt };
    };
    const prime = element(val.primeMt, c("primeLib"), "Prime exceptionnelle", "prime"), frais = element(val.fraisMt, c("fraisLib"), "Remboursement de frais", "frais");
    const l: LigneImport = { ligne: n, matricule: mat, hs25: val.hs25, hs50: val.hs50, hc10: val.hc10, hc25: val.hc25, absNonRem: val.abs, prime, frais };
    if ([l.hs25, l.hs50, l.hc10, l.hc25, l.absNonRem].every((x) => x === null) && !prime && !frais) continue; // ligne laissée vide : ignorée
    lignes.push(l);
  }
  return { lignes, erreurs };
}
