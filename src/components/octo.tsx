"use client";
import { useEffect, useRef, useState } from "react";
import { AssistantRh } from "./assistant-rh";

/** Octo en mini-fenêtre (lot 43) : s'ouvre directement sur la page en cours, se ferme avec Échap ; la conversation reste ouverte pendant la navigation. */
export function Octo({ prenom, suggestions, libelle }: { prenom: string; suggestions: string[]; libelle: string }) {
  const [ouvert, setOuvert] = useState(false);
  const bouton = useRef<HTMLButtonElement>(null), panneau = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ouvert) return;
    panneau.current?.querySelector<HTMLInputElement>("#question-assistant")?.focus();
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") { setOuvert(false); bouton.current?.focus(); } };
    document.addEventListener("keydown", echap);
    return () => document.removeEventListener("keydown", echap);
  }, [ouvert]);
  return (
    <>
      <div ref={panneau} className="octo-fenetre" role="dialog" aria-modal="false" aria-labelledby="octo-titre" hidden={!ouvert}>
        <div className="octo-entete">
          <span className="octo-avatar" aria-hidden="true">🐙</span>
          <div><strong id="octo-titre">Octo</strong><small>Votre assistant RH</small></div>
          <a href="/assistant" className="octo-agrandir" title="Ouvrir en pleine page">Agrandir</a>
          <button type="button" className="octo-fermer" onClick={() => { setOuvert(false); bouton.current?.focus(); }} aria-label="Fermer Octo">×</button>
        </div>
        <AssistantRh prenom={prenom} suggestions={suggestions.slice(0, 4)} compact />
      </div>
      <button ref={bouton} type="button" className="bouton-assistant" aria-expanded={ouvert} aria-controls="octo-titre" onClick={() => setOuvert((o) => !o)}>
        <span aria-hidden="true">🐙</span> {ouvert ? "Fermer Octo" : libelle}
      </button>
    </>
  );
}
