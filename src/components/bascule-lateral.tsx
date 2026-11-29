"use client";
import { useEffect, useState } from "react";
import { Icone } from "./icones";

/** Rabat ou déploie la barre de navigation de gauche (écran large). Le choix est mémorisé dans le navigateur. */
export function BasculeLateral() {
  const [replie, setReplie] = useState(false);
  useEffect(() => { setReplie(document.documentElement.dataset.lateral === "replie"); }, []);
  function basculer() {
    const suivant = !replie;
    if (suivant) document.documentElement.dataset.lateral = "replie"; else delete document.documentElement.dataset.lateral;
    try { localStorage.setItem("octopus_lateral", suivant ? "replie" : "ouvert"); } catch { /* stockage indisponible */ }
    setReplie(suivant);
  }
  return (
    <button type="button" className="icone-bouton bascule-lateral" onClick={basculer} aria-expanded={!replie}
      aria-label={replie ? "Afficher le menu de navigation" : "Rabattre le menu de navigation"} title={replie ? "Afficher le menu" : "Rabattre le menu"}>
      <Icone nom="menu" taille={20} />
    </button>
  );
}
