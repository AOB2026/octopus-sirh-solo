/**
 * Prime mobilité (lot 50). Fonctions pures : barème, calcul mensuel par mode, plafonds d'exonération, indicateurs RSE.
 *
 * Sources (vérifiées en novembre 2026) :
 * - Navigo Mois 2026 : 90,80 € toutes zones ; 88,80 € (zones 2-3), 86,40 € (3-4), 84,40 € (4-5) — ratp.fr / iledefrance-mobilites.fr.
 * - Prise en charge obligatoire de 50 % des abonnements de transport public (art. L3261-2 et R3261-1 du Code du travail).
 * - Prime de transport (carburant) et forfait mobilités durables (art. L3261-3 et L3261-3-1) : plafond d'exonération sociale porté
 *   à 1 000 € par an et par salarié pour les sommes versées jusqu'au 31/12/2026 (décrets du 20 octobre 2026) ; droit commun : 600 € dont 300 € de carburant.
 * - Facteurs d'émission : ordres de grandeur de la Base Empreinte ADEME (kg CO2e par km et par voyageur), à vérifier avant tout usage officiel.
 * La politique d'entreprise (taux de 50 % sur le carburant, prime verte de 20 €, budget équipement des marcheurs) est FICTIVE.
 */
export const MODES = {
  transports_commun: { libelle: "Transports en commun (RATP, RER, bus)", douce: false, co2: 0.005 },
  train: { libelle: "Train (TER, Transilien hors Navigo)", douce: false, co2: 0.03 },
  voiture: { libelle: "Voiture personnelle", douce: false, co2: 0.218 },
  velo: { libelle: "Vélo", douce: true, co2: 0 },
  velo_electrique: { libelle: "Vélo à assistance électrique", douce: true, co2: 0.011 },
  marche: { libelle: "À pied", douce: true, co2: 0 },
} as const;
export type Mode = keyof typeof MODES;
export const estMode = (m: string): m is Mode => Object.hasOwn(MODES, m);

export const NAVIGO_2026: Record<string, number> = { "toutes": 90.8, "2-3": 88.8, "3-4": 86.4, "4-5": 84.4 };
export const CARBURANTS = { gazole: "Gazole", sp95e10: "Sans plomb 95-E10", electrique: "Électrique (recharge)" } as const;
export type Carburant = keyof typeof CARBURANTS;

/** Politique d'entreprise (fictive) et constantes réglementaires. */
export const POLITIQUE = {
  tauxAbonnement: 50,            // % légal minimum
  tauxCarburant: 50,             // % des frais de carburant pris en charge
  primeVerte: 20,                // € par mois pour une mobilité douce
  equipementMarcheurAnnuel: 120, // € par an (chaussures, vêtements de pluie)
  veloPersonnelMensuel: 25,      // € par mois (entretien, équipement) au titre du FMD
  veloElectriqueAnnuelDefaut: 480, // € par an (ordre de grandeur d'une location longue durée), modifiable par le salarié
  joursParMoisDefaut: 18,
  consommationDefaut: 6.5,       // L/100 km
  consommationElectrique: 17,    // kWh/100 km
  prixKwh: 0.25,                 // € / kWh (recharge à domicile, ordre de grandeur)
};
export function plafondAnnuelExonere(date: string): { global: number; carburant: number; regime: string } {
  return date <= "2026-12-31" ? { global: 1000, carburant: 1000, regime: "régime temporaire 2026 (1 000 € par an)" } : { global: 600, carburant: 300, regime: "droit commun (600 € par an dont 300 € de carburant)" };
}

export type PrixCarburant = { gazole: number; sp95e10: number; date: string; source: string };
export const PRIX_REPLI: PrixCarburant = { gazole: 1.8, sp95e10: 1.85, date: "", source: "valeur de repli (source indisponible)" };

export type Ligne = { libelle: string; montant: number; nature: "abonnement" | "gain_non_soumis" | "gain_soumis" };
export type Simulation = { mode: Mode; lignes: Ligne[]; total: number; frais: number; notes: string[]; abonnement: number; co2AnnuelKg: number };
export type Entree = { mode: Mode; distanceKm: number; joursParMois?: number; zones?: string; abonnementMensuel?: number; carburant?: Carburant; consommation?: number; prixVeloAnnuel?: number };

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Montant mensuel de la prise en charge pour un mode, à une date (pour le plafond) et un prix du carburant donnés. */
export function simuler(e: Entree, prix: PrixCarburant, date: string): Simulation {
  const jours = Math.min(Math.max(e.joursParMois ?? POLITIQUE.joursParMoisDefaut, 1), 23);
  const kmMois = 2 * e.distanceKm * jours;
  const plafond = plafondAnnuelExonere(date);
  const lignes: Ligne[] = [], notes: string[] = [];
  let frais = 0, abonnement = 0;
  switch (e.mode) {
    case "transports_commun": {
      abonnement = NAVIGO_2026[e.zones ?? "toutes"] ?? NAVIGO_2026.toutes; frais = abonnement;
      lignes.push({ libelle: `Remboursement Navigo (${POLITIQUE.tauxAbonnement} %)`, montant: r2((abonnement * POLITIQUE.tauxAbonnement) / 100), nature: "abonnement" });
      notes.push(`Navigo Mois ${e.zones && e.zones !== "toutes" ? `zones ${e.zones}` : "toutes zones"} : ${abonnement.toLocaleString("fr-FR")} € en 2026. Prise en charge obligatoire de 50 %, exonérée.`);
      break;
    }
    case "train": {
      abonnement = Math.max(0, Math.min(e.abonnementMensuel ?? 0, 500)); frais = abonnement;
      lignes.push({ libelle: `Remboursement abonnement train (${POLITIQUE.tauxAbonnement} %)`, montant: r2((abonnement * POLITIQUE.tauxAbonnement) / 100), nature: "abonnement" });
      notes.push("Saisissez le prix mensuel de votre abonnement (TER, Transilien…) ; le justificatif est demandé chaque année.");
      break;
    }
    case "voiture": {
      const carb = e.carburant ?? "gazole";
      frais = carb === "electrique" ? (kmMois * POLITIQUE.consommationElectrique / 100) * POLITIQUE.prixKwh : (kmMois * (e.consommation ?? POLITIQUE.consommationDefaut) / 100) * prix[carb];
      const brut = (frais * POLITIQUE.tauxCarburant) / 100, cap = plafond.carburant / 12;
      lignes.push({ libelle: `Prime ${carb === "electrique" ? "recharge électrique" : "carburant"} (${POLITIQUE.tauxCarburant} % des frais)`, montant: r2(Math.min(brut, cap)), nature: "gain_non_soumis" });
      if (brut > cap) notes.push(`Montant limité au plafond exonéré (${plafond.regime}, soit ${r2(cap)} € par mois).`);
      notes.push(carb === "electrique" ? `${POLITIQUE.consommationElectrique} kWh/100 km à ${POLITIQUE.prixKwh} €/kWh.` : `${e.consommation ?? POLITIQUE.consommationDefaut} L/100 km à ${prix[carb].toLocaleString("fr-FR")} €/L (${prix.source}${prix.date ? `, ${prix.date.split("-").reverse().join("/")}` : ""}).`);
      break;
    }
    case "velo": {
      frais = POLITIQUE.veloPersonnelMensuel;
      lignes.push({ libelle: "Forfait mobilités durables (vélo)", montant: POLITIQUE.veloPersonnelMensuel, nature: "gain_non_soumis" });
      lignes.push({ libelle: "Prime verte mobilité douce", montant: POLITIQUE.primeVerte, nature: "gain_non_soumis" });
      notes.push(`Prime verte et forfait mobilités durables exonérés dans la limite de ${plafond.global} € par an.`);
      break;
    }
    case "velo_electrique": {
      const annuel = Math.max(0, Math.min(e.prixVeloAnnuel ?? POLITIQUE.veloElectriqueAnnuelDefaut, 2000)); frais = annuel / 12;
      lignes.push({ libelle: "Forfait mobilités durables (vélo électrique)", montant: r2(Math.min(annuel / 12, plafond.global / 12 - POLITIQUE.primeVerte)), nature: "gain_non_soumis" });
      lignes.push({ libelle: "Prime verte mobilité douce", montant: POLITIQUE.primeVerte, nature: "gain_non_soumis" });
      notes.push(`Coût annuel du vélo électrique retenu : ${annuel.toLocaleString("fr-FR")} € (achat amorti ou location longue durée).`);
      break;
    }
    case "marche": {
      frais = POLITIQUE.equipementMarcheurAnnuel / 12;
      lignes.push({ libelle: "Budget équipement des marcheurs", montant: r2(POLITIQUE.equipementMarcheurAnnuel / 12), nature: "gain_soumis" });
      lignes.push({ libelle: "Prime verte mobilité douce", montant: POLITIQUE.primeVerte, nature: "gain_soumis" });
      notes.push("La marche n'entre pas dans le forfait mobilités durables : ces sommes sont soumises à cotisations.");
      break;
    }
  }
  const total = r2(lignes.reduce((a, l) => a + l.montant, 0));
  return { mode: e.mode, lignes, total, frais: r2(frais), notes, abonnement, co2AnnuelKg: Math.round(kmMois * 11 * MODES[e.mode].co2) };
}

/** Distance à vol d'oiseau (km) et estimation routière (× 1,3) quand l'itinéraire n'est pas disponible. */
export function haversine(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371, rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const estimationRoutiere = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.round(haversine(a, b) * 1.3 * 10) / 10;

/** Coordonnées des établissements (fictifs mais situés dans des communes réelles). */
export const SITES: Record<string, { lat: number; lon: number; adresse: string }> = {
  "Siège (Paris 8e)": { lat: 48.8738, lon: 2.32, adresse: "Paris 8e" },
  "Entrepôt de Gonesse": { lat: 48.9866, lon: 2.449, adresse: "Gonesse (95)" },
  "Magasin de Montreuil": { lat: 48.8638, lon: 2.4485, adresse: "Montreuil (93)" },
  "Magasin de Vélizy": { lat: 48.7838, lon: 2.192, adresse: "Vélizy-Villacoublay (78)" },
};

/** Indicateurs RSE à partir des choix validés : répartition, part de mobilité douce, CO2 estimé et évité par rapport au tout-voiture. */
export function indicateursRse(choix: { mode: Mode; distanceKm: number; jours?: number }[]) {
  const parMode = Object.fromEntries((Object.keys(MODES) as Mode[]).map((m) => [m, 0])) as Record<Mode, number>;
  let co2 = 0, co2Voiture = 0;
  for (const c of choix) {
    parMode[c.mode]++;
    const km = 2 * c.distanceKm * (c.jours ?? POLITIQUE.joursParMoisDefaut) * 11;
    co2 += km * MODES[c.mode].co2; co2Voiture += km * MODES.voiture.co2;
  }
  const douce = choix.filter((c) => MODES[c.mode].douce).length;
  return { total: choix.length, parMode, partDouce: choix.length ? Math.round((douce / choix.length) * 100) : 0, co2Tonnes: Math.round(co2 / 100) / 10, co2EviteTonnes: Math.round((co2Voiture - co2) / 100) / 10 };
}
