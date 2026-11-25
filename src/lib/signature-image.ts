/** Lot 71 : signature manuscrite envoyée par le navigateur (PNG en data URL, taille bornée). */
export function imageSignature(v: unknown): string | undefined {
  const s = typeof v === "string" ? v : "";
  return /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(s) && s.length > 200 && s.length < 400_000 ? s : undefined;
}
export const octetsSignature = (img: string) => Buffer.from(img.split(",")[1], "base64");

/** Lot 72 : deux encarts de signature côte à côte, de même largeur, séparés d'un écart (ils ne se chevauchent jamais). */
export function encartsSignature(marge: number, largeurUtile: number, ecart = 20) {
  const w = (largeurUtile - ecart) / 2;
  return { gauche: { x: marge, w }, droite: { x: marge + largeurUtile - w, w } };
}
