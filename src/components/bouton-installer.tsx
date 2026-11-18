"use client";
import { useEffect, useState } from "react";

type Invite = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
/** Bouton « Installer l'application » (navigateurs compatibles : Chrome, Edge, Android). */
export function BoutonInstaller() {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [etat, setEtat] = useState<"" | "installee" | "standalone">("");
  useEffect(() => {
    if (window.matchMedia?.("(display-mode: standalone)").matches) setEtat("standalone");
    const f = (e: Event) => { e.preventDefault(); setInvite(e as Invite); };
    const g = () => setEtat("installee");
    window.addEventListener("beforeinstallprompt", f); window.addEventListener("appinstalled", g);
    return () => { window.removeEventListener("beforeinstallprompt", f); window.removeEventListener("appinstalled", g); };
  }, []);
  if (etat) return <p className="succes" role="status">{etat === "standalone" ? "Vous utilisez déjà l'application installée." : "Application installée."}</p>;
  if (!invite) return <p className="discret">Sur ordinateur, l&apos;installation se fait depuis l&apos;icône d&apos;installation de la barre d&apos;adresse (Chrome, Edge).</p>;
  return <button type="button" onClick={async () => { await invite.prompt(); const c = await invite.userChoice; if (c.outcome === "accepted") setEtat("installee"); setInvite(null); }}>Installer l&apos;application sur cet appareil</button>;
}
