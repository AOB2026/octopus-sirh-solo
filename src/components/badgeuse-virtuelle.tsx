"use client";
import { useCallback, useEffect, useState } from "react";

type Badge = { heure: string; sens: "E" | "S"; origine: string };
type Etat = { date: string; maintenant: string; badges: Badge[] };
const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const fmt = (m: number) => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
const heureLocale = () => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date());

/** Badgeuse virtuelle (lot 76) : horloge en direct, temps travaillé qui défile, état rafraîchi toutes les 20 secondes. */
export function BadgeuseVirtuelle() {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [horloge, setHorloge] = useState(heureLocale());
  const [message, setMessage] = useState<{ ok?: string; erreur?: string }>({});
  const [enCours, setEnCours] = useState(false);
  const charger = useCallback(async () => {
    try { const r = await fetch("/api/gta/badgeuse", { cache: "no-store" }); if (r.ok) setEtat(await r.json()); } catch { /* réseau : on garde l'état affiché */ }
  }, []);
  useEffect(() => {
    charger();
    const t = setInterval(() => setHorloge(heureLocale()), 1000), p = setInterval(charger, 20000);
    const vis = () => { if (document.visibilityState === "visible") charger(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); clearInterval(p); document.removeEventListener("visibilitychange", vis); };
  }, [charger]);
  const badger = async () => {
    setEnCours(true); setMessage({});
    try {
      const r = await fetch("/api/gta/badgeuse", { method: "POST" }); const j = await r.json();
      if (!r.ok) setMessage({ erreur: j.erreur ?? "Badgeage impossible." });
      else { setEtat(j); setMessage({ ok: `${j.sens === "E" ? "Entrée" : "Sortie"} enregistrée à ${j.heure}.` }); }
    } catch { setMessage({ erreur: "Connexion impossible : réessayez." }); }
    setEnCours(false);
  };
  if (!etat) return <section className="carte badgeuse" aria-busy="true"><h2>Badgeuse virtuelle</h2><p className="discret">Chargement…</p></section>;
  const present = etat.badges.length > 0 && etat.badges[etat.badges.length - 1].sens === "E";
  const maintenant = horloge.slice(0, 5);
  let total = 0, entree: number | null = null;
  for (const b of etat.badges) { if (b.sens === "E") entree = min(b.heure); else if (entree !== null) { total += Math.max(0, min(b.heure) - entree); entree = null; } }
  if (entree !== null) total += Math.max(0, min(maintenant) - entree);
  return (
    <section className={`carte badgeuse ${present ? "present" : "absent"}`} aria-labelledby="t-badgeuse">
      <div className="badgeuse-tete">
        <h2 id="t-badgeuse">Badgeuse virtuelle</h2>
        <span className="badgeuse-horloge" aria-label="Heure actuelle">{horloge}</span>
      </div>
      <p className="badgeuse-etat" role="status">{present ? `Présent(e) depuis ${etat.badges[etat.badges.length - 1].heure}` : etat.badges.length ? "Sorti(e)" : "Pas encore badgé aujourd'hui"} · {`temps badgé : ${fmt(total)}`}</p>
      <button type="button" className={present ? "secondaire badgeuse-bouton" : "badgeuse-bouton"} onClick={badger} disabled={enCours}>{present ? "Badger ma sortie" : "Badger mon entrée"}</button>
      {message.ok && <p className="succes" role="status">{message.ok}</p>}
      {message.erreur && <p className="erreur" role="alert">{message.erreur}</p>}
      {etat.badges.length > 0 && <ol className="badgeuse-liste">{etat.badges.map((b, i) => <li key={i}><span className={`badge ${b.sens === "E" ? "vert" : "gris"}`}>{b.sens === "E" ? "Entrée" : "Sortie"}</span> {b.heure}{b.origine === "virtuel" ? "" : ` · ${b.origine}`}</li>)}</ol>}
      <p className="discret">{`Journée du ${etat.date.split("-").reverse().join("/")} · mise à jour automatique · heure du serveur (Paris).`}</p>
    </section>
  );
}
