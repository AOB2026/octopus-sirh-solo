"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Signature manuscrite à la souris, au stylet ou au doigt (écran tactile).
 * L'image (PNG, fond transparent) est placée dans un champ caché `nom` pour être envoyée avec le formulaire.
 */
export function SignatureManuscrite({ nom = "signature", libelle = "Votre signature", requis = true, onChange }: { nom?: string; libelle?: string; requis?: boolean; onChange?: (png: string) => void }) {
  const toile = useRef<HTMLCanvasElement>(null), dessin = useRef(false), dernier = useRef<{ x: number; y: number } | null>(null);
  const [png, setPng] = useState(""), [vide, setVide] = useState(true);
  useEffect(() => {
    const c = toile.current!; const r = window.devicePixelRatio || 1;
    c.width = c.clientWidth * r; c.height = c.clientHeight * r;
    const x = c.getContext("2d")!; x.scale(r, r); x.lineCap = "round"; x.lineJoin = "round"; x.lineWidth = 2.4; x.strokeStyle = "#0b2a6b";
  }, []);
  const pos = (e: React.PointerEvent) => { const b = toile.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const finir = () => {
    if (!dessin.current) return; dessin.current = false; dernier.current = null;
    const v = toile.current!.toDataURL("image/png"); setPng(v); setVide(false); onChange?.(v);
  };
  const effacer = () => { const c = toile.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); setPng(""); setVide(true); onChange?.(""); };
  return (
    <div className="signature-manuscrite">
      <span className="signature-libelle">{libelle}</span>
      <canvas ref={toile} className="signature-toile" role="img" aria-label={`${libelle} : signez dans ce cadre avec la souris ou le doigt`} data-vide={vide ? "1" : "0"}
        onPointerDown={(e) => { e.preventDefault(); toile.current!.setPointerCapture(e.pointerId); dessin.current = true; dernier.current = pos(e); const x = toile.current!.getContext("2d")!; const p = pos(e); x.beginPath(); x.arc(p.x, p.y, 1.1, 0, Math.PI * 2); x.fillStyle = "#0b2a6b"; x.fill(); }}
        onPointerMove={(e) => { if (!dessin.current) return; const x = toile.current!.getContext("2d")!; const p = pos(e), d = dernier.current!; x.beginPath(); x.moveTo(d.x, d.y); x.lineTo(p.x, p.y); x.stroke(); dernier.current = p; }}
        onPointerUp={finir} onPointerCancel={finir} onPointerLeave={finir} />
      {vide && <span className="signature-indice" aria-hidden="true">Signez ici</span>}
      <div className="signature-actions"><button type="button" className="bouton-lien" onClick={effacer} disabled={vide}>Effacer</button>{!vide && <span className="discret">✓ Signature prête</span>}</div>
      <input type="hidden" name={nom} value={png} />
      {requis && <input className="signature-requise" tabIndex={-1} aria-hidden="true" required value={png} onChange={() => {}} />}
    </div>
  );
}
