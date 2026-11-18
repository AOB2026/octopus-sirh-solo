/**
 * Environnements (lot 54). « production » par défaut ; « recette » quand ENVIRONNEMENT=recette.
 * En recette, l'application n'utilise JAMAIS DATABASE_URL (base de production) : seulement DATABASE_URL_RECETTE,
 * ou, à défaut, une base PostgreSQL embarquée (PGlite) propre au service, réinitialisée à chaque déploiement.
 */
export const estRecette = () => process.env.ENVIRONNEMENT === "recette";
export function urlBase(): string | undefined {
  return estRecette() ? process.env.DATABASE_URL_RECETTE || undefined : process.env.DATABASE_URL || undefined;
}
export const dossierPglite = () => (estRecette() ? "./.data-recette" : "./.data");
