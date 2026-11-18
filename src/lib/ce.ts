/**
 * Offres du comité d'entreprise / CSE (lot 45). Catalogue FICTIF de démonstration : partenaires, prix et réductions inventés.
 * En production, ce catalogue viendrait de la plateforme du CSE (par API ou import).
 */
export type CategorieCe = "parcs" | "concerts" | "spectacles" | "musees" | "sports" | "coffrets";
export const CATEGORIES_CE: Record<CategorieCe, string> = { parcs: "Parcs d'attraction", concerts: "Concerts", spectacles: "Dîners-spectacles", musees: "Musées et expositions", sports: "Matchs et sport", coffrets: "Coffrets cadeaux" };
export type OffreCe = { id: string; categorie: CategorieCe; titre: string; partenaire: string; prixPublic: number; prixCe: number; validite: string; description: string };
export const OFFRES_CE: OffreCe[] = [
  { id: "parc-1", categorie: "parcs", titre: "Journée en parc d'attraction (adulte)", partenaire: "Parc Aventure Île-de-France (fictif)", prixPublic: 62, prixCe: 41, validite: "2027-06-30", description: "Billet daté, valable une journée, accès à toutes les attractions." },
  { id: "parc-2", categorie: "parcs", titre: "Parc animalier, billet famille (2 adultes, 2 enfants)", partenaire: "Zoo des Plaines (fictif)", prixPublic: 96, prixCe: 64, validite: "2027-03-31", description: "Billet non daté, valable un an à partir de l'achat." },
  { id: "concert-1", categorie: "concerts", titre: "Concert symphonique, catégorie 2", partenaire: "Salle Pleyel-sur-Seine (fictif)", prixPublic: 58, prixCe: 39, validite: "2027-01-31", description: "Saison 2026-2027, dans la limite des places disponibles." },
  { id: "concert-2", categorie: "concerts", titre: "Festival d'été, pass 1 jour", partenaire: "Festival des Berges (fictif)", prixPublic: 75, prixCe: 52, validite: "2027-07-15", description: "Pass journée, programmation annoncée au printemps." },
  { id: "spectacle-1", categorie: "spectacles", titre: "Dîner-spectacle cabaret, formule menu", partenaire: "Cabaret Lumière (fictif)", prixPublic: 129, prixCe: 89, validite: "2027-04-30", description: "Dîner trois plats et revue ; réservation obligatoire." },
  { id: "musee-1", categorie: "musees", titre: "Pass musées, 2 jours", partenaire: "Réseau des musées parisiens (fictif)", prixPublic: 55, prixCe: 38, validite: "2027-12-31", description: "Accès libre aux collections permanentes de plus de 50 musées." },
  { id: "musee-2", categorie: "musees", titre: "Exposition temporaire, billet coupe-file", partenaire: "Grand Palais éphémère (fictif)", prixPublic: 22, prixCe: 15, validite: "2027-02-28", description: "Créneau horaire à choisir à la réservation." },
  { id: "sport-1", categorie: "sports", titre: "Match de football, tribune latérale", partenaire: "Club de la capitale (fictif)", prixPublic: 45, prixCe: 30, validite: "2027-05-31", description: "Matchs de championnat, hors affiches." },
  { id: "sport-2", categorie: "sports", titre: "Match de rugby, catégorie 3", partenaire: "Stade de l'Ouest (fictif)", prixPublic: 35, prixCe: 24, validite: "2027-05-31", description: "Saison régulière." },
  { id: "sport-3", categorie: "sports", titre: "Match de basket, catégorie 2", partenaire: "Arena Est (fictif)", prixPublic: 30, prixCe: 20, validite: "2027-04-30", description: "Saison régulière, places numérotées." },
  { id: "coffret-1", categorie: "coffrets", titre: "Coffret de chocolats artisanaux (500 g)", partenaire: "Chocolaterie du Marais (fictif)", prixPublic: 42, prixCe: 29, validite: "2027-01-15", description: "Livraison au magasin ou au siège." },
  { id: "coffret-2", categorie: "coffrets", titre: "Coffret soins beauté", partenaire: "Institut Douceur (fictif)", prixPublic: 69, prixCe: 45, validite: "2027-12-31", description: "Soin du visage d'une heure dans un institut partenaire." },
];
export const offreCe = (id: string) => OFFRES_CE.find((o) => o.id === id);
