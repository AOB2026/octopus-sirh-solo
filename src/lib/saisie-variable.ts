/** Saisie en masse GTA, mode « Variables » : contrôle de la valeur saisie (fonction pure, partagée par l'écran et les tests). */
/** Valeur d'une variable saisie en masse : nombre strictement positif, deux décimales au plus (virgule ou point). */
export function controleValeurVariable(v: string, negatif = false): string | null {
  const t = v.trim();
  if (!t) return "Renseignez la valeur à saisir.";
  if (negatif && /^-\d{1,6}([.,]\d{1,2})?$/.test(t)) return Number(t.replace(",", ".")) === 0 ? "La valeur doit être différente de 0." : null;
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(t)) return `« ${t} » n'est pas une valeur valide : nombre positif, deux décimales au plus (ex. 2 ou 1,5).`;
  if (Number(t.replace(",", ".")) <= 0) return "La valeur doit être supérieure à 0 (pour annuler une saisie, utilisez « Effacer » ou 0 dans la matrice).";
  return null;
}

/** Seule la régularisation accepte un montant négatif ; les autres variables (heures, jours, primes) sont positives. */
export const negatifAutorise = (code?: string) => code === "REGULARISATION";
