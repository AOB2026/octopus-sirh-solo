import type { FiltreTableur } from "./tableur-paie-db";

/** Paramètres d'URL du tableur de paie (écran et export Excel partagent la même lecture). */
export function filtreDepuisParams(u: URLSearchParams): FiltreTableur {
  return {
    familles: u.getAll("fam"), rubriques: u.getAll("r"), q: u.get("q") ?? "", service: u.get("service") ?? "",
    tri: u.get("tri") ?? "", sens: u.get("sens") === "desc" ? "desc" : "asc",
  };
}
export function paramsDepuisFiltre(idPeriode: number, f: FiltreTableur, maj: Partial<FiltreTableur> = {}): string {
  const x = { ...f, ...maj }, u = new URLSearchParams();
  u.set("periode", String(idPeriode));
  for (const v of x.familles) u.append("fam", v);
  for (const v of x.rubriques) u.append("r", v);
  if (x.q) u.set("q", x.q); if (x.service) u.set("service", x.service);
  if (x.tri) { u.set("tri", x.tri); u.set("sens", x.sens); }
  return u.toString();
}
