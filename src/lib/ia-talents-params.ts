import type { Criteres } from "./ia-talents";
export function criteresDepuis(u: URLSearchParams): Criteres {
  const min = Number(u.get("min"));
  return { service: u.get("service") || undefined, contrat: u.get("contrat") || undefined, entretienPositif: u.get("positif") === "1", scoreMin: Number.isFinite(min) && min > 0 ? Math.min(100, min) : undefined, q: u.get("q") || undefined };
}
export function paramsDepuis(c: Criteres): string {
  const u = new URLSearchParams();
  if (c.service) u.set("service", c.service); if (c.contrat) u.set("contrat", c.contrat); if (c.entretienPositif) u.set("positif", "1"); if (c.scoreMin) u.set("min", String(c.scoreMin)); if (c.q) u.set("q", c.q);
  return u.toString();
}
