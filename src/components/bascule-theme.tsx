"use client";
import { useEffect, useState } from "react";
import { Icone } from "./icones";

/** Bascule clair / sombre. Le choix est mémorisé dans le navigateur ; sans choix, le thème du système s'applique. */
export function BasculeTheme() {
  const [sombre, setSombre] = useState(false);
  useEffect(() => {
    setSombre(document.documentElement.dataset.theme === "dark" || (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches));
  }, []);
  function basculer() {
    const suivant = sombre ? "light" : "dark";
    document.documentElement.dataset.theme = suivant;
    try { localStorage.setItem("octopus_theme", suivant); } catch { /* stockage indisponible : le choix vaut pour cette page seulement */ }
    setSombre(!sombre);
  }
  return (
    <button type="button" className="icone-bouton" onClick={basculer} aria-label={sombre ? "Passer au thème clair" : "Passer au thème sombre"} title={sombre ? "Thème clair" : "Thème sombre"}>
      <Icone nom={sombre ? "soleil" : "lune"} taille={20} />
    </button>
  );
}
