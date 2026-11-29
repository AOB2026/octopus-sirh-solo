"use client";
import { useEffect, useRef, useState } from "react";

/** Liens qui renvoient un fichier généré (PDF le plus souvent). Les exports tableur, Word ou PowerPoint gardent leur téléchargement normal. */
const estFichier = (u: URL) => (u.pathname.startsWith("/api/") || u.pathname.startsWith("/coffre/document/")) && !/format=(xlsx|docx|pptx|csv|zip)/i.test(u.search) && !/\.(xlsx|docx|pptx|csv|zip)$/i.test(u.pathname);
const modeApplication = () => matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true || innerWidth <= 760;

/**
 * Lot 80 : sur l'application mobile (ou un petit écran), un PDF ouvert depuis le SIRH s'affiche dans une visionneuse
 * avec un bouton « Fermer » qui ramène au module d'origine, au lieu de quitter l'application.
 */
export function VisionneusePdf() {
  const [doc, setDoc] = useState<{ url: string; nom: string } | null>(null);
  const [charge, setCharge] = useState(false);
  const fermerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    async function surClic(ev: MouseEvent) {
      if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || !modeApplication()) return;
      const a = (ev.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.dataset.visionneuse === "non") return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || !estFichier(u)) return;
      ev.preventDefault();
      setCharge(true);
      try {
        const r = await fetch(u.href, { credentials: "same-origin" });
        const type = r.headers.get("content-type") ?? "";
        if (!r.ok || !/pdf/i.test(type)) { location.href = u.href; return; }
        const nom = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "document.pdf";
        setDoc({ url: URL.createObjectURL(await r.blob()), nom });
      } catch { location.href = u.href; } finally { setCharge(false); }
    }
    document.addEventListener("click", surClic);
    return () => document.removeEventListener("click", surClic);
  }, []);
  useEffect(() => {
    if (!doc) return;
    fermerRef.current?.focus();
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") fermer(); };
    document.addEventListener("keydown", echap);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", echap); document.body.style.overflow = ""; };
  });
  function fermer() { if (doc) URL.revokeObjectURL(doc.url); setDoc(null); }
  return (
    <>
      {charge && <div className="visionneuse-charge" role="status">Ouverture du document…</div>}
      {doc && (
        <div className="visionneuse" role="dialog" aria-modal="true" aria-label={`Document : ${doc.nom}`}>
          <div className="visionneuse-barre">
            <button ref={fermerRef} type="button" onClick={fermer} className="visionneuse-fermer">✕ Fermer</button>
            <span className="visionneuse-titre">{doc.nom}</span>
            <a href={doc.url} download={doc.nom} data-visionneuse="non" className="bouton secondaire">Télécharger</a>
          </div>
          <iframe src={doc.url} title={doc.nom} className="visionneuse-cadre" />
        </div>
      )}
    </>
  );
}
