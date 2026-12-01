import Papa from "papaparse";

/** Lecture et contrôle du fichier collaborateurs.csv. Fonctions pures, sans base de données. */

export const TYPES_CONTRAT = ["CDI", "CDD", "Alternance", "Stage", "Freelance"] as const;
export const PROFILS = ["RH_ADMIN", "MANAGER", "COLLABORATEUR"] as const;
const CONTRATS_A_TERME = ["CDD", "Stage", "Alternance"];

const COLONNES_OBLIGATOIRES = [
  "id_collaborateur", "nom", "prenom", "email", "date_naissance", "date_embauche",
  "type_contrat", "code_service", "intitule_poste", "niveau_classification",
  "salaire_brut_mensuel", "taux_temps_travail", "solde_cp", "solde_rtt", "profil_acces",
] as const;
const COLONNES_OPTIONNELLES = ["id_manager", "niveau_formation", "competences_cles", "date_fin_contrat"] as const;

export type Severite = "erreur" | "avertissement";
export type Anomalie = {
  ligne: number; // numéro de ligne dans le fichier (l'en-tête est la ligne 1)
  idCollaborateur: string;
  nom: string;
  colonne: string;
  severite: Severite;
  message: string;
};

export type LigneValide = {
  ligne: number;
  idCollaborateur: number;
  nom: string;
  prenom: string;
  email: string;
  dateNaissance: string; // AAAA-MM-JJ
  dateEmbauche: string;
  typeContrat: string;
  codeService: string;
  intitulePoste: string;
  niveauClassification: string;
  salaireBrutMensuel: number;
  tauxTempsTravail: number;
  soldeCp: number;
  soldeRtt: number;
  idManager: number | null;
  profilAcces: string;
  niveauFormation: string | null;
  competencesCles: string | null;
  dateFinContrat: string | null;
};

export type ResultatLecture = {
  encodage: "utf-8" | "windows-1252";
  separateur: ";" | ",";
  lignesLues: number;
  lignes: LigneValide[];
  anomalies: Anomalie[];
  erreurFatale: string | null;
};

export function decoderTexte(octets: Uint8Array): { texte: string; encodage: "utf-8" | "windows-1252" } {
  try {
    const t = new TextDecoder("utf-8", { fatal: true }).decode(octets);
    return { texte: t.replace(/^﻿/, ""), encodage: "utf-8" };
  } catch {
    return { texte: new TextDecoder("windows-1252").decode(octets), encodage: "windows-1252" };
  }
}

/** Accepte JJ/MM/AAAA et AAAA-MM-JJ. Retourne AAAA-MM-JJ, ou null si la date n'existe pas. */
export function lireDate(brut: string): string | null {
  const v = brut.trim();
  let j: number, m: number, a: number;
  let r = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  if (r) { j = +r[1]; m = +r[2]; a = +r[3]; }
  else if ((r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v))) { a = +r[1]; m = +r[2]; j = +r[3]; }
  else return null;
  const d = new Date(Date.UTC(a, m - 1, j));
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== m - 1 || d.getUTCDate() !== j) return null;
  return `${String(a).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(j).padStart(2, "0")}`;
}

/** Accepte « 2151.01 » et « 2151,01 ». */
export function lireNombre(brut: string): number | null {
  const v = brut.trim().replace(/\s/g, "").replace(",", ".");
  if (v === "" || !/^-?\d+(\.\d+)?$/.test(v)) return null;
  return Number(v);
}

const INTITULE_SUSPECT = /(teur|eur)(trice|use|euse)/i; // ex. « Directeurtrice », « Contrôleuruse »

/** managersExistants : identifiants déjà présents dans le SIRH ; un manager absent du fichier mais connu du SIRH n'est pas signalé. */
export function lireCollaborateurs(octets: Uint8Array, managersExistants?: ReadonlySet<number>): ResultatLecture {
  const { texte, encodage } = decoderTexte(octets);
  const premiereLigne = texte.split(/\r?\n/, 1)[0] ?? "";
  const separateur: ";" | "," = (premiereLigne.match(/;/g)?.length ?? 0) >= (premiereLigne.match(/,/g)?.length ?? 0) ? ";" : ",";

  const base: ResultatLecture = { encodage, separateur, lignesLues: 0, lignes: [], anomalies: [], erreurFatale: null };

  const parsed = Papa.parse<Record<string, string>>(texte, {
    header: true,
    delimiter: separateur,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim().toLowerCase(),
  });

  const colonnes = parsed.meta.fields ?? [];
  const manquantes = COLONNES_OBLIGATOIRES.filter((c) => !colonnes.includes(c));
  if (manquantes.length > 0) {
    base.erreurFatale = `Colonnes obligatoires absentes du fichier : ${manquantes.join(", ")}. Vérifiez la première ligne du fichier.`;
    return base;
  }

  const anomalies = base.anomalies;
  const lignes = base.lignes;
  const vusId = new Map<number, number>(); // id -> ligne
  base.lignesLues = parsed.data.length;

  parsed.data.forEach((brut, i) => {
    const ligne = i + 2;
    const get = (c: string) => (brut[c] ?? "").trim();
    const ctx = { ligne, idCollaborateur: get("id_collaborateur"), nom: `${get("prenom")} ${get("nom")}`.trim() };
    const err = (colonne: string, message: string) => anomalies.push({ ...ctx, colonne, severite: "erreur", message });
    const avert = (colonne: string, message: string) => anomalies.push({ ...ctx, colonne, severite: "avertissement", message });
    let rejet = false;
    const refuser = (colonne: string, message: string) => { err(colonne, message); rejet = true; };

    // Identifiant
    const idNum = lireNombre(get("id_collaborateur"));
    let id = 0;
    if (idNum === null || !Number.isInteger(idNum) || idNum <= 0) refuser("id_collaborateur", `L'identifiant « ${get("id_collaborateur")} » n'est pas un nombre entier valide.`);
    else if (vusId.has(idNum)) refuser("id_collaborateur", `L'identifiant ${idNum} est déjà utilisé à la ligne ${vusId.get(idNum)}. Cette ligne est ignorée.`);
    else { id = idNum; vusId.set(idNum, ligne); }

    for (const c of ["nom", "prenom", "email", "code_service", "intitule_poste", "niveau_classification"]) {
      if (get(c) === "") refuser(c, `La colonne « ${c} » est vide.`);
    }
    if (get("email") !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(get("email"))) refuser("email", `L'adresse « ${get("email")} » n'a pas un format valide.`);

    const naissance = lireDate(get("date_naissance"));
    if (!naissance) refuser("date_naissance", `La date de naissance « ${get("date_naissance")} » est absente ou n'existe pas (formats acceptés : JJ/MM/AAAA ou AAAA-MM-JJ).`);
    const embauche = lireDate(get("date_embauche"));
    if (!embauche) refuser("date_embauche", `La date d'embauche « ${get("date_embauche")} » est absente ou n'existe pas (formats acceptés : JJ/MM/AAAA ou AAAA-MM-JJ).`);

    const type = get("type_contrat");
    if (!(TYPES_CONTRAT as readonly string[]).includes(type)) refuser("type_contrat", `Le type de contrat « ${type} » n'est pas reconnu (valeurs : ${TYPES_CONTRAT.join(", ")}).`);
    const profil = get("profil_acces");
    if (!(PROFILS as readonly string[]).includes(profil)) refuser("profil_acces", `Le profil d'accès « ${profil} » n'est pas reconnu (valeurs : ${PROFILS.join(", ")}).`);

    const salaire = lireNombre(get("salaire_brut_mensuel"));
    if (salaire === null || salaire <= 0) refuser("salaire_brut_mensuel", `Le salaire « ${get("salaire_brut_mensuel")} » doit être un nombre strictement positif.`);
    const taux = lireNombre(get("taux_temps_travail"));
    if (taux === null || taux <= 0 || taux > 1) refuser("taux_temps_travail", `Le taux de temps de travail « ${get("taux_temps_travail")} » doit être compris entre 0 (exclu) et 1.`);
    const cp = lireNombre(get("solde_cp"));
    if (cp === null) refuser("solde_cp", `Le solde de congés payés « ${get("solde_cp")} » n'est pas un nombre.`);
    const rtt = lireNombre(get("solde_rtt"));
    if (rtt === null) refuser("solde_rtt", `Le solde de RTT « ${get("solde_rtt")} » n'est pas un nombre.`);
    if (cp !== null && cp < 0) avert("solde_cp", `Le solde de congés payés est négatif (${cp}).`);
    if (rtt !== null && rtt < 0) avert("solde_rtt", `Le solde de RTT est négatif (${rtt}).`);

    // Colonnes facultatives
    let idManager: number | null = null;
    if (get("id_manager") !== "") {
      const m = lireNombre(get("id_manager"));
      if (m === null || !Number.isInteger(m)) refuser("id_manager", `L'identifiant du manager « ${get("id_manager")} » n'est pas un nombre entier.`);
      else idManager = m;
    }
    let dateFin: string | null = null;
    if (get("date_fin_contrat") !== "") {
      dateFin = lireDate(get("date_fin_contrat"));
      if (!dateFin) refuser("date_fin_contrat", `La date de fin de contrat « ${get("date_fin_contrat")} » n'existe pas.`);
    }

    // Avertissements de cohérence (la ligne reste importée)
    if (!rejet) {
      if (CONTRATS_A_TERME.includes(type) && !dateFin) avert("date_fin_contrat", `Un contrat ${type} devrait avoir une date de fin.`);
      if (type === "CDI" && dateFin) avert("date_fin_contrat", "Un CDI ne devrait pas avoir de date de fin de contrat.");
      if (dateFin && embauche && dateFin <= embauche) avert("date_fin_contrat", `La date de fin (${dateFin}) n'est pas postérieure à la date d'embauche (${embauche}).`);
      if (naissance && embauche && embauche < addYears(naissance, 16)) avert("date_embauche", "La personne aurait moins de 16 ans à la date d'embauche.");
      if (INTITULE_SUSPECT.test(get("intitule_poste"))) avert("intitule_poste", `L'intitulé « ${get("intitule_poste")} » semble mal formé (féminisation).`);
      if (idManager !== null && idManager === id) avert("id_manager", "La personne est son propre manager.");
    }
    if (rejet) return;

    lignes.push({
      ligne, idCollaborateur: id, nom: get("nom"), prenom: get("prenom"), email: get("email"),
      dateNaissance: naissance!, dateEmbauche: embauche!, typeContrat: type, codeService: get("code_service"),
      intitulePoste: get("intitule_poste"), niveauClassification: get("niveau_classification"),
      salaireBrutMensuel: salaire!, tauxTempsTravail: taux!, soldeCp: cp!, soldeRtt: rtt!,
      idManager, profilAcces: profil,
      niveauFormation: get("niveau_formation") || null,
      competencesCles: get("competences_cles") || null,
      dateFinContrat: dateFin,
    });
  });

  controlesTransversaux(lignes, anomalies, managersExistants);
  anomalies.sort((a, b) => a.ligne - b.ligne);
  return base;
}

function addYears(iso: string, n: number): string {
  const [a, m, j] = iso.split("-").map(Number);
  return `${String(a + n).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(j).padStart(2, "0")}`;
}

/** Contrôles qui portent sur l'ensemble du fichier : doublons d'e-mail, managers inconnus, boucles. */
function controlesTransversaux(lignes: LigneValide[], anomalies: Anomalie[], managersExistants?: ReadonlySet<number>) {
  const ctx = (l: LigneValide) => ({ ligne: l.ligne, idCollaborateur: String(l.idCollaborateur), nom: `${l.prenom} ${l.nom}` });
  const avert = (l: LigneValide, colonne: string, message: string) => anomalies.push({ ...ctx(l), colonne, severite: "avertissement", message });

  const emails = new Map<string, LigneValide>();
  for (const l of lignes) {
    const k = l.email.toLowerCase();
    const premier = emails.get(k);
    if (premier) avert(l, "email", `L'adresse « ${l.email} » est déjà utilisée à la ligne ${premier.ligne}. Un seul compte de connexion sera créé.`);
    else emails.set(k, l);
  }

  const parId = new Map(lignes.map((l) => [l.idCollaborateur, l]));
  for (const l of lignes) {
    if (l.idManager !== null && l.idManager !== l.idCollaborateur && !parId.has(l.idManager) && !managersExistants?.has(l.idManager)) {
      avert(l, "id_manager", managersExistants ? `Le manager ${l.idManager} n'existe ni dans le fichier ni dans le SIRH.` : `Le manager ${l.idManager} n'existe pas dans le fichier.`);
    }
    if (l.idManager === null && !/\b(PDG|DG)\b|directeur g[ée]n[ée]ral|directrice g[ée]n[ée]rale/i.test(l.intitulePoste)) {
      avert(l, "id_manager", `Aucun manager indiqué pour « ${l.intitulePoste} ».`);
    }
  }

  // Boucle hiérarchique : on remonte la chaîne de managers.
  const dejaSignale = new Set<number>();
  for (const l of lignes) {
    const chemin: number[] = [];
    let courant: LigneValide | undefined = l;
    while (courant && courant.idManager !== null && courant.idManager !== courant.idCollaborateur) {
      if (chemin.includes(courant.idCollaborateur)) {
        const boucle = chemin.slice(chemin.indexOf(courant.idCollaborateur));
        if (!boucle.some((x) => dejaSignale.has(x))) {
          boucle.forEach((x) => dejaSignale.add(x));
          avert(parId.get(boucle[0])!, "id_manager", `Boucle hiérarchique entre les identifiants ${boucle.join(" → ")} → ${boucle[0]}.`);
        }
        break;
      }
      chemin.push(courant.idCollaborateur);
      courant = parId.get(courant.idManager);
    }
  }
}
