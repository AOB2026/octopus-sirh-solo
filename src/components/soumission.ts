"use client";
import { useEffect, useRef, useTransition, type FormEvent } from "react";

/**
 * Envoi d'un formulaire à une action serveur SANS réinitialisation automatique des champs en cas d'erreur
 * (React vide un formulaire après chaque action : l'utilisateur perdrait son texte). Le formulaire n'est vidé
 * qu'en cas de succès, si `viderSiOk` est vrai.
 */
export function useSoumission(action: (fd: FormData) => void, etat: { ok?: string; erreur?: string }, viderSiOk = false) {
  const ref = useRef<HTMLFormElement>(null);
  const [, demarrer] = useTransition();
  useEffect(() => { if (viderSiOk && etat.ok) ref.current?.reset(); }, [etat, viderSiOk]);
  const surEnvoi = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    const bouton = (ev.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (bouton?.name) fd.set(bouton.name, bouton.value);
    demarrer(() => action(fd));
  };
  return { ref, surEnvoi };
}
