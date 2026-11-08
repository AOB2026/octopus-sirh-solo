/** Petit générateur pseudo-aléatoire reproductible : les données de démonstration sont identiques à chaque chargement. */
export function prng(graine: number) {
  return () => { graine |= 0; graine = (graine + 0x6d2b79f5) | 0; let t = Math.imul(graine ^ (graine >>> 15), 1 | graine); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
