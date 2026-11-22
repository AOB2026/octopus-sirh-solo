"use client";
import { useEffect, useState } from "react";

/** Lien complet (avec l'adresse du site) et bouton pour le copier dans le presse-papiers. */
export function CopierLien({ chemin, libelle = "Lien du futur salarié" }: { chemin: string; libelle?: string }) {
  const [url, setUrl] = useState(chemin), [copie, setCopie] = useState(false);
  useEffect(() => { setUrl(window.location.origin + chemin); }, [chemin]);
  const copier = async () => {
    try { await navigator.clipboard.writeText(url); } catch { const z = document.getElementById("lien-a-copier") as HTMLInputElement | null; z?.select(); document.execCommand?.("copy"); }
    setCopie(true); setTimeout(() => setCopie(false), 2500);
  };
  return (
    <div className="copier-lien">
      <label htmlFor="lien-a-copier">{libelle}</label>
      <div className="copier-lien-ligne">
        <input id="lien-a-copier" readOnly value={url} onFocus={(e) => e.target.select()} />
        <button type="button" className="secondaire" onClick={copier}>{copie ? "Lien copié ✓" : "Copier le lien"}</button>
      </div>
    </div>
  );
}
