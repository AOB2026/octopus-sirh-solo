"use client";
import { useEffect } from "react";

/** Centre horizontalement l'organigramme (la direction en haut, au milieu) quand il est plus large que l'écran. */
export function CentrerOrganigramme() {
  useEffect(() => {
    const z = document.querySelector<HTMLElement>(".arbre-centre"), r = z?.querySelector<HTMLElement>(".organi-racine .noeud");
    if (!z || !r || z.scrollWidth <= z.clientWidth) return;
    const b = r.getBoundingClientRect(), c = z.getBoundingClientRect();
    z.scrollLeft += b.left + b.width / 2 - (c.left + c.width / 2);
  }, []);
  return null;
}
