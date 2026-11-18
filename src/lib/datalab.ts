/**
 * DataLab Paie (lot 36) : moteur de requêtes déclaratives en LECTURE SEULE. Fonctions pures.
 * Le navigateur n'envoie jamais de SQL : seulement une définition (vue autorisée, champs, filtres, formule, regroupement)
 * vérifiée ici contre une liste blanche. Les vues sont construites côté serveur à partir des données de paie, déjà restreintes aux RH.
 * Garde-fous : nombre de lignes plafonné, temps de calcul limité, formule analysée par un petit interpréteur (aucun eval).
 */

export type TypeChamp = "texte" | "nombre" | "date";
export type Champ = { cle: string; libelle: string; type: TypeChamp };
export type Vue = { id: string; libelle: string; description: string; champs: Champ[] };
const c = (cle: string, libelle: string, type: TypeChamp = "texte"): Champ => ({ cle, libelle, type });
const n = (cle: string, libelle: string) => c(cle, libelle, "nombre");
const ID = [c("periode", "Période"), n("matricule", "Matricule"), c("nom", "Nom"), c("prenom", "Prénom"), c("service", "Service")];

export const VUES: Vue[] = [
  { id: "vw_payroll_employee", libelle: "Salariés (dossier de paie)", description: "Une ligne par salarié payé sur la période.", champs: [...ID, c("classification", "Classification"), c("categorie", "Catégorie"), c("type_contrat", "Contrat"), n("taux_temps", "Taux de temps"), n("salaire_contractuel", "Salaire contractuel (temps plein)"), c("date_entree", "Date d'entrée", "date"), c("date_sortie", "Date de sortie", "date"), c("cycle", "Cycle horaire"), c("mode_paiement", "Mode de paiement"), c("iban_renseigne", "IBAN renseigné"), c("dossier_modifie_le", "Dossier modifié le", "date"), n("jours_avant_fin_mois", "Jours entre la modification du dossier et la fin du mois")] },
  { id: "vw_payroll_result", libelle: "Résultats de paie (bulletins)", description: "Totaux du bulletin : validé si la période est validée, sinon calcul provisoire.", champs: [...ID, c("statut_periode", "Statut de la période"), c("debut_periode", "Début de période", "date"), c("fin_periode", "Fin de période", "date"), c("classification", "Classification"), c("categorie", "Catégorie"), n("brut", "Brut"), n("net_imposable", "Net imposable"), n("net_a_payer", "Net à payer"), n("pas", "Prélèvement à la source"), n("cotisations_salariales", "Cotisations salariales"), n("cotisations_patronales", "Cotisations patronales"), n("cout_employeur", "Coût employeur"), n("heures", "Heures rémunérées"), n("prorata", "Prorata de présence"), n("primes", "Primes du mois"), n("moyenne_primes_6m", "Moyenne des primes (6 mois)"), n("salaire_contractuel", "Salaire contractuel"), n("minimum_legal", "Minimum légal"), n("minimum_conventionnel", "Minimum conventionnel"), c("date_entree", "Date d'entrée", "date"), c("date_sortie", "Date de sortie", "date"), c("mode_paiement", "Mode de paiement"), c("iban_renseigne", "IBAN renseigné"), c("dossier_modifie_le", "Dossier modifié le", "date")] },
  { id: "vw_payroll_variable", libelle: "Variables du mois", description: "Saisie des variables par salarié.", champs: [...ID, n("hs25", "Heures sup. 25 %"), n("hs50", "Heures sup. 50 %"), n("hc10", "Heures compl. 10 %"), n("hc25", "Heures compl. 25 %"), n("heures_variables", "Total heures variables"), n("abs_non_remuneree", "Absence non rémunérée (j)"), n("maladie_jours", "Maladie (j)"), n("nb_lignes", "Lignes ponctuelles"), n("total_gains", "Total gains ponctuels"), n("total_retenues", "Total retenues ponctuelles"), n("nb_doublons", "Lignes en double"), c("rappel_sans_commentaire", "Rappel sans commentaire"), c("verifie", "Bulletin vérifié"), c("commentaire", "Commentaire")] },
  { id: "vw_payroll_absence", libelle: "Absences GTA / paie", description: "Rapprochement des absences validées dans la GTA et des absences reprises en paie.", champs: [...ID, n("jours_gta_non_remunere", "GTA : absence non rémunérée (j)"), n("jours_gta_maladie", "GTA : maladie (j)"), n("jours_gta_conges", "GTA : CP et RTT (j)"), n("jours_paie_non_remunere", "Paie : absence non rémunérée (j)"), n("jours_paie_maladie", "Paie : maladie (j)"), n("ecart_non_remunere", "Écart non rémunéré (GTA - paie)"), n("ecart_maladie", "Écart maladie (GTA - paie)")] },
  { id: "vw_payroll_contribution", libelle: "Cotisations (lignes)", description: "Une ligne par cotisation et par salarié.", champs: [...ID, c("code", "Code"), c("libelle", "Cotisation"), c("organisme", "Organisme"), c("risque", "Risque"), n("base", "Base"), n("part_salariale", "Part salariale"), n("part_patronale", "Part patronale")] },
  { id: "vw_payroll_comparison", libelle: "Comparaison des minima", description: "Minima légal, conventionnel et d'entreprise par rapport au salaire (temps de travail du salarié).", champs: [...ID, c("classification", "Classification"), n("minimum_legal", "Minimum légal"), n("minimum_conventionnel", "Minimum conventionnel"), n("minimum_entreprise", "Minimum d'entreprise"), n("contractuel", "Contractuel"), n("verse", "Versé"), n("applicable", "Minimum applicable"), n("ecart", "Écart"), c("conforme", "Conforme"), c("source", "Source du minimum")] },
  { id: "vw_payroll_anomaly", libelle: "Anomalies", description: "Anomalies enregistrées dans le centre d'anomalies.", champs: [...ID, c("controle", "Contrôle"), c("priorite", "Priorité"), c("statut", "Statut"), c("libelle", "Libellé"), c("valeur_detectee", "Valeur détectée"), c("valeur_attendue", "Valeur attendue"), c("decision", "Décision")] },
  { id: "vw_payroll_retroactivity", libelle: "Rectifications et rappels", description: "Bulletins rectificatifs (annule et remplace) et écarts.", champs: [...ID, n("numero", "N° de rectificatif"), c("motif", "Motif"), n("ecart_brut", "Écart brut"), n("ecart_net", "Écart net"), n("ecart_cout", "Écart coût employeur"), c("date", "Date", "date")] },
];
export const vue = (id: string) => VUES.find((v) => v.id === id);

export type Operateur = "=" | "!=" | ">" | ">=" | "<" | "<=" | "contient" | "vide" | "non_vide";
export const OPERATEURS: Record<Operateur, string> = { "=": "égal à", "!=": "différent de", ">": "supérieur à", ">=": "supérieur ou égal à", "<": "inférieur à", "<=": "inférieur ou égal à", contient: "contient", vide: "est vide", non_vide: "n'est pas vide" };
export type Agregat = "SUM" | "AVG" | "MIN" | "MAX" | "COUNT";
export const AGREGATS: Record<Agregat, string> = { SUM: "Somme", AVG: "Moyenne", MIN: "Minimum", MAX: "Maximum", COUNT: "Nombre" };
export type Definition = {
  vue: string; periodes: number[]; // identifiants de périodes (vide = période courante)
  champs: string[]; filtres: { champ: string; op: Operateur; valeur: string }[];
  formule?: { nom: string; expression: string } | null;
  groupe: string[]; agregations: { champ: string; fn: Agregat }[];
  tri?: { champ: string; sens: "asc" | "desc" } | null; limite: number;
};
export const LIMITE_MAX = 5000, DUREE_MAX_MS = 3000;
type Valeurs = Record<string, string | number | null>;
/** Ligne d'une vue ; `_prec` et `_precAn` portent les valeurs du mois précédent et du même mois de l'année précédente (PREVIOUS_MONTH, PREVIOUS_YEAR). */
export type Ligne = { [k: string]: string | number | null | Valeurs | undefined; _prec?: Valeurs | null; _precAn?: Valeurs | null };

/** Vérifie une définition contre la liste blanche. Renvoie les erreurs lisibles. */
export function verifierDefinition(d: Definition): string[] {
  const e: string[] = [];
  const v = vue(d.vue);
  if (!v) return ["Vue inconnue : seules les vues autorisées du DataLab peuvent être interrogées."];
  const cles = new Set(v.champs.map((x) => x.cle));
  const nomF = d.formule?.nom?.trim();
  if (d.formule && d.formule.expression.trim()) {
    if (!nomF || !/^[a-z][a-z0-9_]{1,30}$/.test(nomF) || cles.has(nomF)) e.push("Nom de la colonne calculée : lettres minuscules, chiffres et « _ », différent des champs de la vue.");
    try { analyser(d.formule.expression, cles); } catch (x) { e.push(`Formule : ${(x as Error).message}`); }
  }
  const avecCalc = new Set([...cles, ...(nomF && d.formule?.expression.trim() ? [nomF] : [])]);
  for (const ch of d.champs) if (!avecCalc.has(ch)) e.push(`Champ inconnu : ${ch}.`);
  for (const f of d.filtres) { if (!avecCalc.has(f.champ)) e.push(`Filtre sur un champ inconnu : ${f.champ}.`); if (!(f.op in OPERATEURS)) e.push("Opérateur de filtre inconnu."); }
  for (const g of d.groupe) if (!avecCalc.has(g)) e.push(`Regroupement sur un champ inconnu : ${g}.`);
  for (const a of d.agregations) { if (!(a.fn in AGREGATS)) e.push("Agrégation inconnue."); if (a.fn !== "COUNT" && !avecCalc.has(a.champ)) e.push(`Agrégation sur un champ inconnu : ${a.champ}.`); }
  if (d.groupe.length > 3) e.push("Trois regroupements au plus.");
  if (d.tri && !avecCalc.has(d.tri.champ) && !d.agregations.some((a) => libAgregat(a) === d.tri!.champ)) e.push("Tri sur un champ inconnu.");
  if (!(d.limite >= 1 && d.limite <= LIMITE_MAX)) e.push(`Nombre de lignes : entre 1 et ${LIMITE_MAX}.`);
  if (d.periodes.length > 24) e.push("24 périodes au plus.");
  return e;
}
export const libAgregat = (a: { champ: string; fn: Agregat }) => (a.fn === "COUNT" ? "nombre" : `${a.fn.toLowerCase()}_${a.champ}`);

// ───────────── Langage de formule contrôlé ─────────────
type Noeud = { t: "num"; v: number } | { t: "str"; v: string } | { t: "champ"; v: string } | { t: "op"; op: string; g: Noeud; d: Noeud } | { t: "neg"; e: Noeud } | { t: "fn"; nom: string; args: Noeud[] };
export const FONCTIONS = ["IF", "AND", "OR", "ABS", "ROUND", "MIN", "MAX", "SUM", "AVG", "COUNT", "DIFFERENCE", "PERCENT_CHANGE", "PREVIOUS_MONTH", "PREVIOUS_YEAR", "CONTRACT_VALUE", "CONVENTIONAL_MINIMUM", "LEGAL_MINIMUM"] as const;
const ARITE: Record<string, [number, number]> = { IF: [3, 3], AND: [1, 9], OR: [1, 9], ABS: [1, 1], ROUND: [1, 2], MIN: [1, 9], MAX: [1, 9], SUM: [1, 9], AVG: [1, 9], COUNT: [1, 9], DIFFERENCE: [2, 2], PERCENT_CHANGE: [2, 2], PREVIOUS_MONTH: [1, 1], PREVIOUS_YEAR: [1, 1], CONTRACT_VALUE: [0, 0], CONVENTIONAL_MINIMUM: [0, 0], LEGAL_MINIMUM: [0, 0] };

/** Analyse une formule (nombres, "textes", champs, + - * /, comparaisons, fonctions de la liste). Lève une erreur lisible. */
export function analyser(src: string, champs: Set<string>): Noeud {
  if (src.length > 500) throw new Error("500 caractères au plus.");
  const jetons: string[] = [];
  const re = /\s*(\d+(?:[.,]\d+)?|"[^"]*"|[A-Za-z_][A-Za-z0-9_]*|<=|>=|<>|!=|[-+*/(),<>=])/y;
  let i = 0;
  while (i < src.length) {
    if (/^\s*$/.test(src.slice(i))) break;
    re.lastIndex = i; const m = re.exec(src);
    if (!m) throw new Error(`caractère inattendu près de « ${src.slice(i, i + 10).trim()} ».`);
    jetons.push(m[1]); i = re.lastIndex;
  }
  let p = 0;
  const voir = () => jetons[p], prendre = () => jetons[p++];
  const attendre = (x: string) => { if (prendre() !== x) throw new Error(`« ${x} » attendu.`); };
  const comparaison = (): Noeud => { let g = somme(); while (["=", "<>", "!=", "<", "<=", ">", ">="].includes(voir())) { const op = prendre(); g = { t: "op", op: op === "!=" ? "<>" : op, g, d: somme() }; } return g; };
  const somme = (): Noeud => { let g = produit(); while (voir() === "+" || voir() === "-") { const op = prendre(); g = { t: "op", op, g, d: produit() }; } return g; };
  const produit = (): Noeud => { let g = unaire(); while (voir() === "*" || voir() === "/") { const op = prendre(); g = { t: "op", op, g, d: unaire() }; } return g; };
  const unaire = (): Noeud => (voir() === "-" ? (prendre(), { t: "neg", e: unaire() }) : primaire());
  const primaire = (): Noeud => {
    const j = prendre();
    if (j === undefined) throw new Error("formule incomplète.");
    if (j === "(") { const e = comparaison(); attendre(")"); return e; }
    if (/^\d/.test(j)) return { t: "num", v: Number(j.replace(",", ".")) };
    if (j.startsWith('"')) return { t: "str", v: j.slice(1, -1) };
    if (/^[A-Za-z_]/.test(j)) {
      if (voir() === "(") {
        const nom = j.toUpperCase();
        if (!(nom in ARITE)) throw new Error(`fonction inconnue : ${j}. Fonctions autorisées : ${FONCTIONS.join(", ")}.`);
        prendre(); const args: Noeud[] = [];
        if (voir() !== ")") { args.push(comparaison()); while (voir() === ",") { prendre(); args.push(comparaison()); } }
        attendre(")");
        const [mi, ma] = ARITE[nom];
        if (args.length < mi || args.length > ma) throw new Error(`${nom} attend ${mi === ma ? mi : `${mi} à ${ma}`} argument(s).`);
        if ((nom === "PREVIOUS_MONTH" || nom === "PREVIOUS_YEAR") && args[0].t !== "champ") throw new Error(`${nom} attend un nom de champ.`);
        return { t: "fn", nom, args };
      }
      if (!champs.has(j)) throw new Error(`champ inconnu : ${j}.`);
      return { t: "champ", v: j };
    }
    throw new Error(`symbole inattendu « ${j} ».`);
  };
  const r = comparaison();
  if (p < jetons.length) throw new Error(`symbole inattendu « ${jetons[p]} ».`);
  return r;
}

type Val = number | string | boolean | null;
const num = (v: Val) => (v === null || v === "" ? null : typeof v === "boolean" ? (v ? 1 : 0) : typeof v === "number" ? v : Number.isFinite(Number(v)) ? Number(v) : null);
const vrai = (v: Val) => !(v === null || v === false || v === 0 || v === "" || v === "non");
export function evaluer(nd: Noeud, l: Ligne): Val {
  switch (nd.t) {
    case "num": case "str": return nd.v;
    case "champ": return (l[nd.v] ?? null) as Val;
    case "neg": { const x = num(evaluer(nd.e, l)); return x === null ? null : -x; }
    case "op": {
      const a = evaluer(nd.g, l), b = evaluer(nd.d, l);
      if (["+", "-", "*", "/"].includes(nd.op)) {
        const x = num(a), y = num(b);
        if (x === null || y === null) return null;
        return nd.op === "+" ? x + y : nd.op === "-" ? x - y : nd.op === "*" ? x * y : y === 0 ? null : x / y;
      }
      const x = num(a), y = num(b), cmp = x !== null && y !== null ? x - y : String(a ?? "").localeCompare(String(b ?? ""), "fr");
      return nd.op === "=" ? cmp === 0 : nd.op === "<>" ? cmp !== 0 : nd.op === "<" ? cmp < 0 : nd.op === "<=" ? cmp <= 0 : nd.op === ">" ? cmp > 0 : cmp >= 0;
    }
    case "fn": {
      const A = () => nd.args.map((x) => evaluer(x, l)), nums = () => A().map(num).filter((x): x is number => x !== null);
      switch (nd.nom) {
        case "IF": return vrai(evaluer(nd.args[0], l)) ? evaluer(nd.args[1], l) : evaluer(nd.args[2], l);
        case "AND": return nd.args.every((x) => vrai(evaluer(x, l)));
        case "OR": return nd.args.some((x) => vrai(evaluer(x, l)));
        case "ABS": { const x = num(evaluer(nd.args[0], l)); return x === null ? null : Math.abs(x); }
        case "ROUND": { const x = num(evaluer(nd.args[0], l)), d = nd.args[1] ? num(evaluer(nd.args[1], l)) ?? 0 : 0; return x === null ? null : Math.round(x * 10 ** d) / 10 ** d; }
        case "MIN": { const v = nums(); return v.length ? Math.min(...v) : null; }
        case "MAX": { const v = nums(); return v.length ? Math.max(...v) : null; }
        case "SUM": return nums().reduce((s, x) => s + x, 0);
        case "AVG": { const v = nums(); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; }
        case "COUNT": return A().filter((x) => x !== null && x !== "").length;
        case "DIFFERENCE": { const [x, y] = A().map(num); return x === null || y === null ? null : x - y; }
        case "PERCENT_CHANGE": { const [x, y] = A().map(num); return x === null || y === null || y === 0 ? null : ((x - y) / Math.abs(y)) * 100; }
        case "PREVIOUS_MONTH": return (l._prec?.[(nd.args[0] as { v: string }).v] ?? null) as Val;
        case "PREVIOUS_YEAR": return (l._precAn?.[(nd.args[0] as { v: string }).v] ?? null) as Val;
        case "CONTRACT_VALUE": return (l.salaire_contractuel ?? l.contractuel ?? null) as Val;
        case "CONVENTIONAL_MINIMUM": return (l.minimum_conventionnel ?? null) as Val;
        case "LEGAL_MINIMUM": return (l.minimum_legal ?? null) as Val;
      }
    }
  }
  return null;
}

export type Resultat = { colonnes: { cle: string; libelle: string; type: TypeChamp }[]; lignes: Record<string, string | number | null>[]; total: number; tronque: boolean; dureeMs: number };

/** Exécute une définition vérifiée sur les lignes d'une vue. */
export function executer(d: Definition, lignes: Ligne[], horloge: () => number = Date.now): Resultat {
  const t0 = horloge(), v = vue(d.vue)!;
  const garde = (i: number) => { if (i % 500 === 0 && horloge() - t0 > DUREE_MAX_MS) throw new Error("Requête trop longue : ajoutez des filtres ou réduisez le nombre de périodes."); };
  const cles = new Set(v.champs.map((x) => x.cle));
  const calc = d.formule && d.formule.expression.trim() ? { nom: d.formule.nom.trim(), ast: analyser(d.formule.expression, cles) } : null;
  const typeDe = (k: string): TypeChamp => v.champs.find((x) => x.cle === k)?.type ?? "nombre";
  let rows: Record<string, string | number | null>[] = lignes.map((l, i) => {
    garde(i);
    const r: Record<string, string | number | null> = {};
    for (const [k, x] of Object.entries(l)) if (!k.startsWith("_")) r[k] = x as string | number | null;
    if (calc) { const x = evaluer(calc.ast, l); r[calc.nom] = typeof x === "boolean" ? (x ? "oui" : "non") : typeof x === "number" ? Math.round(x * 100) / 100 : x; }
    return r;
  });
  const passe = (r: Record<string, string | number | null>, f: Definition["filtres"][number]) => {
    const x = r[f.champ];
    if (f.op === "vide") return x === null || x === "";
    if (f.op === "non_vide") return !(x === null || x === "");
    if (f.op === "contient") return String(x ?? "").toLowerCase().includes(f.valeur.trim().toLowerCase());
    const nx = typeof x === "number" ? x : null, nv = Number(f.valeur.replace(",", ".").trim());
    const cmp = nx !== null && f.valeur.trim() !== "" && Number.isFinite(nv) ? nx - nv : String(x ?? "").localeCompare(f.valeur.trim(), "fr", { sensitivity: "base" });
    return f.op === "=" ? cmp === 0 : f.op === "!=" ? cmp !== 0 : f.op === ">" ? cmp > 0 : f.op === ">=" ? cmp >= 0 : f.op === "<" ? cmp < 0 : cmp <= 0;
  };
  rows = rows.filter((r, i) => (garde(i), d.filtres.every((f) => passe(r, f))));
  const champsSortie = d.champs.length ? d.champs : v.champs.map((x) => x.cle);
  let colonnes = [...champsSortie, ...(calc && !champsSortie.includes(calc.nom) ? [calc.nom] : [])].map((k) => ({ cle: k, libelle: v.champs.find((x) => x.cle === k)?.libelle ?? k, type: calc && k === calc.nom ? "nombre" as TypeChamp : typeDe(k) }));
  if (d.groupe.length || d.agregations.length) {
    const groupes = new Map<string, Record<string, string | number | null>[]>();
    for (const r of rows) { const k = JSON.stringify(d.groupe.map((g) => r[g])); groupes.set(k, [...(groupes.get(k) ?? []), r]); }
    const aggs = d.agregations.length ? d.agregations : [{ champ: "", fn: "COUNT" as Agregat }];
    rows = [...groupes.values()].map((rs) => {
      const o: Record<string, string | number | null> = {};
      for (const g of d.groupe) o[g] = rs[0][g];
      for (const a of aggs) {
        const vals = rs.map((r) => r[a.champ]).filter((x): x is number => typeof x === "number");
        const res = a.fn === "COUNT" ? rs.length : !vals.length ? null : a.fn === "SUM" ? vals.reduce((s, x) => s + x, 0) : a.fn === "AVG" ? vals.reduce((s, x) => s + x, 0) / vals.length : a.fn === "MIN" ? Math.min(...vals) : Math.max(...vals);
        o[libAgregat(a)] = res === null ? null : Math.round(res * 100) / 100;
      }
      return o;
    });
    colonnes = [...d.groupe.map((g) => ({ cle: g, libelle: v.champs.find((x) => x.cle === g)?.libelle ?? g, type: typeDe(g) })), ...aggs.map((a) => ({ cle: libAgregat(a), libelle: a.fn === "COUNT" ? "Nombre" : `${AGREGATS[a.fn]} de ${v.champs.find((x) => x.cle === a.champ)?.libelle ?? a.champ}`, type: "nombre" as TypeChamp }))];
  } else rows = rows.map((r) => Object.fromEntries(colonnes.map((col) => [col.cle, r[col.cle] ?? null])));
  if (d.tri) {
    const k = d.tri.champ, s = d.tri.sens === "desc" ? -1 : 1;
    rows.sort((a, b) => { const x = a[k], y = b[k]; if (x === y) return 0; if (x === null) return 1; if (y === null) return -1; return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "fr")) * s; });
  }
  const total = rows.length;
  return { colonnes, lignes: rows.slice(0, d.limite), total, tronque: total > d.limite, dureeMs: horloge() - t0 };
}

/** Requêtes de contrôle prêtes à l'emploi (exemples métier du cahier des charges). */
export const REQUETES_TYPES: { id: string; nom: string; description: string; def: Omit<Definition, "periodes"> }[] = [
  { id: "sous_minimum", nom: "Salaire sous le minimum applicable", description: "Comparaison des minima : écart négatif.", def: { vue: "vw_payroll_comparison", champs: ["matricule", "nom", "prenom", "classification", "contractuel", "applicable", "ecart", "source"], filtres: [{ champ: "conforme", op: "=", valeur: "non" }], groupe: [], agregations: [], tri: { champ: "ecart", sens: "asc" }, limite: 500 } },
  { id: "brut_15", nom: "Brut en hausse ou baisse de plus de 15 %", description: "Variation par rapport au mois précédent.", def: { vue: "vw_payroll_result", champs: ["periode", "matricule", "nom", "prenom", "brut", "variation_pct"], formule: { nom: "variation_pct", expression: "IF(ABS(PERCENT_CHANGE(brut, PREVIOUS_MONTH(brut))) > 15, ROUND(PERCENT_CHANGE(brut, PREVIOUS_MONTH(brut)), 1), \"\")" }, filtres: [{ champ: "variation_pct", op: "non_vide", valeur: "" }], groupe: [], agregations: [], tri: { champ: "variation_pct", sens: "desc" }, limite: 500 } },
  { id: "net_negatif", nom: "Net à payer négatif", description: "Bulletins dont le net est négatif.", def: { vue: "vw_payroll_result", champs: ["periode", "matricule", "nom", "prenom", "brut", "net_a_payer"], filtres: [{ champ: "net_a_payer", op: "<", valeur: "0" }], groupe: [], agregations: [], tri: null, limite: 500 } },
  { id: "sans_variable_temps", nom: "Salariés sans variable de temps", description: "Aucune heure variable ni absence saisie sur le mois.", def: { vue: "vw_payroll_variable", champs: ["periode", "matricule", "nom", "prenom", "heures_variables", "abs_non_remuneree", "maladie_jours"], formule: { nom: "sans_temps", expression: "IF(AND(heures_variables = 0, abs_non_remuneree = 0, maladie_jours = 0), \"oui\", \"non\")" }, filtres: [{ champ: "sans_temps", op: "=", valeur: "oui" }], groupe: [], agregations: [], tri: null, limite: 500 } },
  { id: "absence_gta", nom: "Absence de la GTA absente de la paie", description: "Absences validées dans la GTA non reprises dans les variables.", def: { vue: "vw_payroll_absence", champs: ["periode", "matricule", "nom", "prenom", "jours_gta_non_remunere", "jours_paie_non_remunere", "jours_gta_maladie", "jours_paie_maladie"], formule: { nom: "ecart_total", expression: "ABS(ecart_non_remunere) + ABS(ecart_maladie)" }, filtres: [{ champ: "ecart_total", op: ">", valeur: "0" }], groupe: [], agregations: [], tri: { champ: "ecart_total", sens: "desc" }, limite: 500 } },
  { id: "prime_inhabituelle", nom: "Prime supérieure à deux fois la moyenne des 6 derniers mois", description: "Prime du mois comparée à la moyenne des primes des six mois précédents.", def: { vue: "vw_payroll_result", champs: ["periode", "matricule", "nom", "prenom", "primes", "moyenne_primes_6m"], formule: { nom: "inhabituelle", expression: "IF(AND(moyenne_primes_6m > 0, primes > 2 * moyenne_primes_6m), \"oui\", \"non\")" }, filtres: [{ champ: "inhabituelle", op: "=", valeur: "oui" }], groupe: [], agregations: [], tri: null, limite: 500 } },
  { id: "doublon_prime", nom: "Doublon de prime ou de ligne", description: "Lignes ponctuelles saisies deux fois à l'identique.", def: { vue: "vw_payroll_variable", champs: ["periode", "matricule", "nom", "prenom", "nb_lignes", "nb_doublons"], filtres: [{ champ: "nb_doublons", op: ">", valeur: "0" }], groupe: [], agregations: [], tri: null, limite: 500 } },
  { id: "sortie_complet", nom: "Salarié sorti avec salaire mensuel complet", description: "Date de sortie dans le mois mais prorata de présence à 100 %.", def: { vue: "vw_payroll_result", champs: ["periode", "matricule", "nom", "prenom", "date_sortie", "prorata", "brut"], formule: { nom: "sortie_dans_mois", expression: "IF(AND(date_sortie <> \"\", date_sortie < fin_periode), \"oui\", \"non\")" }, filtres: [{ champ: "sortie_dans_mois", op: "=", valeur: "oui" }, { champ: "prorata", op: ">=", valeur: "1" }], groupe: [], agregations: [], tri: null, limite: 500 } },
  { id: "entree_sans_prorata", nom: "Salarié entré sans prorata", description: "Entrée après le 1er du mois mais prorata à 100 %.", def: { vue: "vw_payroll_result", champs: ["periode", "matricule", "nom", "prenom", "date_entree", "prorata"], formule: { nom: "entree_dans_mois", expression: "IF(date_entree > debut_periode, \"oui\", \"non\")" }, filtres: [{ champ: "entree_dans_mois", op: "=", valeur: "oui" }, { champ: "prorata", op: ">=", valeur: "1" }], groupe: [], agregations: [], tri: null, limite: 500 } },
  { id: "virement_sans_iban", nom: "Net à payer par virement sans coordonnées bancaires", description: "Écart possible avec le fichier de virement.", def: { vue: "vw_payroll_result", champs: ["periode", "matricule", "nom", "prenom", "net_a_payer", "mode_paiement", "iban_renseigne"], filtres: [{ champ: "mode_paiement", op: "=", valeur: "virement" }, { champ: "iban_renseigne", op: "=", valeur: "non" }], groupe: [], agregations: [], tri: null, limite: 500 } },
  { id: "rappel_sans_commentaire", nom: "Rappel de salaire sans commentaire", description: "Ligne de rappel ou de régularisation sans commentaire de saisie.", def: { vue: "vw_payroll_variable", champs: ["periode", "matricule", "nom", "prenom", "total_gains", "commentaire"], filtres: [{ champ: "rappel_sans_commentaire", op: "=", valeur: "oui" }], groupe: [], agregations: [], tri: null, limite: 500 } },
  { id: "rib_recent", nom: "Dossier de paie modifié peu avant le paiement", description: "Dossier (coordonnées bancaires…) modifié dans les 5 derniers jours du mois.", def: { vue: "vw_payroll_employee", champs: ["periode", "matricule", "nom", "prenom", "dossier_modifie_le", "jours_avant_fin_mois", "mode_paiement"], filtres: [{ champ: "jours_avant_fin_mois", op: ">=", valeur: "0" }, { champ: "jours_avant_fin_mois", op: "<=", valeur: "5" }], groupe: [], agregations: [], tri: { champ: "dossier_modifie_le", sens: "desc" }, limite: 500 } },
  { id: "rectifications", nom: "Montant différent après rectification", description: "Bulletins annulés et remplacés avec un écart de net.", def: { vue: "vw_payroll_retroactivity", champs: ["periode", "matricule", "nom", "prenom", "numero", "motif", "ecart_brut", "ecart_net"], filtres: [{ champ: "ecart_net", op: "!=", valeur: "0" }], groupe: [], agregations: [], tri: null, limite: 500 } },
  { id: "masse_service", nom: "Masse salariale par service", description: "Regroupement : brut, coût employeur et effectif par service.", def: { vue: "vw_payroll_result", champs: [], filtres: [], groupe: ["service"], agregations: [{ champ: "brut", fn: "SUM" }, { champ: "cout_employeur", fn: "SUM" }, { champ: "", fn: "COUNT" }], tri: { champ: "sum_brut", sens: "desc" }, limite: 500 } },
];

// ───────────── Définition ↔ paramètres d'adresse (le constructeur visuel est un formulaire GET : la requête reste partageable) ─────────────
type Params = { get(k: string): string | null; getAll(k: string): string[] };
export function definitionDepuisParams(sp: Params, periodeDefaut: number | null): Definition {
  const filtres: Definition["filtres"] = [], agregations: Definition["agregations"] = [];
  for (let i = 0; i < 3; i++) {
    const champ = sp.get(`f${i}c`), op = sp.get(`f${i}o`) as Operateur | null;
    if (champ && op) filtres.push({ champ, op, valeur: sp.get(`f${i}v`) ?? "" });
    const fn = sp.get(`a${i}f`) as Agregat | null;
    if (fn) agregations.push({ fn, champ: fn === "COUNT" ? "" : sp.get(`a${i}c`) ?? "" });
  }
  const expr = (sp.get("fe") ?? "").trim();
  const periodes = sp.getAll("p").map(Number).filter((x) => Number.isInteger(x) && x > 0);
  const tri = sp.get("tri");
  return {
    vue: sp.get("vue") ?? "vw_payroll_result", periodes: periodes.length ? periodes : periodeDefaut ? [periodeDefaut] : [],
    champs: sp.getAll("ch").filter(Boolean), filtres, formule: expr ? { nom: (sp.get("fn") ?? "calcul").trim() || "calcul", expression: expr } : null,
    groupe: sp.getAll("g").filter(Boolean).slice(0, 3), agregations, tri: tri ? { champ: tri, sens: sp.get("sens") === "desc" ? "desc" : "asc" } : null,
    limite: Math.min(LIMITE_MAX, Math.max(1, Number(sp.get("lim")) || 200)),
  };
}
export function paramsDepuisDefinition(d: Definition): URLSearchParams {
  const u = new URLSearchParams({ vue: d.vue, lim: String(d.limite) });
  for (const p of d.periodes) u.append("p", String(p));
  for (const c of d.champs) u.append("ch", c);
  d.filtres.slice(0, 3).forEach((f, i) => { u.set(`f${i}c`, f.champ); u.set(`f${i}o`, f.op); u.set(`f${i}v`, f.valeur); });
  if (d.formule?.expression) { u.set("fn", d.formule.nom); u.set("fe", d.formule.expression); }
  for (const g of d.groupe) u.append("g", g);
  d.agregations.slice(0, 3).forEach((a, i) => { u.set(`a${i}f`, a.fn); if (a.champ) u.set(`a${i}c`, a.champ); });
  if (d.tri) { u.set("tri", d.tri.champ); u.set("sens", d.tri.sens); }
  return u;
}
