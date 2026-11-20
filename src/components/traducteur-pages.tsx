"use client";
import { useEffect } from "react";
import { MOTIFS_EN, PAGES_EN } from "@/lib/i18n-pages-en";
import { MODELES_EN, MOTIFS_EN_2, PAGES_EN_2 } from "@/lib/i18n-pages-en-2";

/**
 * Traduction des écrans en anglais (correctif) : remplace, après l'affichage, les textes connus du dictionnaire
 * dans la page (contenu central, volet, barre supérieure), y compris les contenus chargés ensuite (observateur).
 * Les données (noms, intitulés) et les zones marquées data-no-translate ne sont pas modifiées.
 */
const ATTRS = ["placeholder", "aria-label", "title"] as const;
const NOMBRE = /\d+(?:[.,\u202f\u00a0 ]\d+)*/g;
function traduireTexte(t: string, profondeur = 0): string | null {
  const c = t.trim(); if (!c) return null;
  const d = PAGES_EN[c] ?? PAGES_EN_2[c];
  if (d !== undefined) return t.replace(c, d);
  for (const [re, rep] of MOTIFS_EN) if (re.test(c)) return t.replace(c, c.replace(re, rep));
  // Textes avec des nombres : on cherche le modèle (« # » à la place de chaque nombre) puis on remet les nombres dans l'ordre.
  const nombres = c.match(NOMBRE);
  if (nombres) {
    const m = MODELES_EN[c.replace(NOMBRE, "#")];
    if (m !== undefined) { let i = 0; return t.replace(c, m.replace(/#/g, () => nombres[i++] ?? "#")); }
  }
  if (profondeur < 3) for (const [re, f] of MOTIFS_EN_2) { const x = c.match(re); if (x) return t.replace(c, f(x, (y) => traduireTexte(y, profondeur + 1) ?? y)); }
  // Listes « A, B, C + 4 » : traduites seulement si chaque élément est connu.
  if (profondeur === 0 && c.includes(", ")) {
    const m = c.match(/^(.+?)( \+ \d+)?$/)!;
    const parts = m[1].split(", ").map((p) => PAGES_EN[p] ?? PAGES_EN_2[p]);
    if (parts.every((p) => p !== undefined)) return t.replace(c, parts.join(", ") + (m[2] ?? ""));
  }
  return null;
}
function traduire(racine: Node) {
  const w = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n: Node | null = racine;
  while (n) {
    if (n.nodeType === Node.ELEMENT_NODE) {
      const e = n as Element;
      if (e.closest("[data-no-translate], script, style, textarea")) { n = w.nextNode(); continue; }
      for (const a of ATTRS) { const v = e.getAttribute(a); if (v) { const r = traduireTexte(v); if (r !== null && r !== v) e.setAttribute(a, r); } }
    } else if (n.nodeType === Node.TEXT_NODE && n.parentElement && !n.parentElement.closest("[data-no-translate], script, style, textarea")) {
      const v = n.textContent ?? ""; const r = traduireTexte(v); if (r !== null && r !== v) n.textContent = r;
    }
    n = w.nextNode();
  }
}
export function TraducteurPages({ langue }: { langue: string }) {
  useEffect(() => {
    if (langue !== "en") return;
    document.documentElement.lang = "en";
    traduire(document.body);
    const o = new MutationObserver((ms) => { for (const m of ms) { if (m.type === "characterData") traduire(m.target); else m.addedNodes.forEach((x) => traduire(x)); } });
    o.observe(document.body, { subtree: true, childList: true, characterData: true });
    return () => { o.disconnect(); document.documentElement.lang = "fr"; };
  }, [langue]);
  return null;
}
