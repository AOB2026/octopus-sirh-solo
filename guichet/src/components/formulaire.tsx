"use client";
import { useActionState, useEffect, useRef, useTransition } from "react";
import type { Etat } from "@/app/actions";

/** Formulaire branché sur une action serveur : messages d'erreur et de succès, bouton désactivé pendant l'envoi, saisie conservée en cas d'erreur. */
export function Formulaire({ action, children, bouton, className = "formulaire", variante, vider = false }: {
  action: (e: Etat, f: FormData) => Promise<Etat>; children?: React.ReactNode; bouton: string; className?: string; variante?: "secondaire" | "danger"; vider?: boolean;
}) {
  const [etat, act, enCours] = useActionState<Etat, FormData>(action, {});
  const [attente, demarrer] = useTransition();
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (etat.ok && vider) ref.current?.reset(); }, [etat, vider]);
  const occupe = enCours || attente;
  return (
    <form ref={ref} className={className} onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); demarrer(() => act(f)); }}>
      {children}
      {etat.erreur && <p className="erreur" role="alert">{etat.erreur}</p>}
      {etat.ok && <p className="succes" role="status">{etat.ok}</p>}
      <div><button type="submit" className={variante} disabled={occupe}>{occupe ? "Envoi…" : bouton}</button></div>
    </form>
  );
}
