"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { captationAction, texteAction } from "./actions";

type Reco = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] & { length: number } }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };

/** Rafraîchit la page régulièrement pendant l'entretien (consentements, demandes d'arrêt, transcription). */
export function Rafraichir({ secondes = 4 }: { secondes?: number }) {
  const router = useRouter();
  useEffect(() => { const t = setInterval(() => router.refresh(), secondes * 1000); return () => clearInterval(t); }, [router, secondes]);
  return null;
}

/** Captation (organisateur) : reconnaissance vocale du navigateur, texte envoyé au fil de l'eau. S'arrête dès qu'une demande d'arrêt arrive. */
export function Captation({ id, captation, peutDemarrer, motifBlocage }: { id: number; captation: string; peutDemarrer: boolean; motifBlocage?: string }) {
  const router = useRouter();
  const reco = useRef<Reco | null>(null);
  const actif = useRef(false);
  const [message, setMessage] = useState<string | null>(null);
  const [provisoire, setProvisoire] = useState("");
  const [compatible, setCompatible] = useState(true);
  useEffect(() => { const w = window as unknown as Record<string, unknown>; setCompatible(!!(w.SpeechRecognition || w.webkitSpeechRecognition)); }, []);

  const arreterLocal = () => { actif.current = false; try { reco.current?.stop(); } catch {} reco.current = null; setProvisoire(""); };
  // Arrêt imposé par le serveur (demande d'un participant, retrait de consentement).
  useEffect(() => { if (captation !== "en_cours" && actif.current) { arreterLocal(); setMessage("Captation arrêtée."); } }, [captation]);
  useEffect(() => () => arreterLocal(), []);

  const lancerReco = () => {
    const w = window as unknown as Record<string, new () => Reco>;
    const C = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!C) return;
    const r = new C(); r.lang = "fr-FR"; r.continuous = true; r.interimResults = true;
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) void texteAction(id, t).then((x) => { if (!x.ok) { arreterLocal(); setMessage(x.erreur ?? "Captation arrêtée."); router.refresh(); } });
        else interim += t;
      }
      setProvisoire(interim);
    };
    r.onerror = (e) => { if (e.error === "not-allowed") { arreterLocal(); setMessage("Micro refusé par le navigateur."); } };
    r.onend = () => { if (actif.current) { try { r.start(); } catch {} } };
    reco.current = r; actif.current = true; r.start();
  };
  const demarrer = async () => {
    setMessage(null);
    const x = await captationAction(id, "demarrer");
    if (!x.ok) { setMessage(x.erreur ?? "Impossible de démarrer."); return; }
    if (compatible) lancerReco(); else setMessage("Ce navigateur ne propose pas la reconnaissance vocale : saisissez vos notes ci-dessous.");
    router.refresh();
  };
  const suspendre = async () => { arreterLocal(); await captationAction(id, "suspendre"); router.refresh(); };

  return (
    <div className="carte captation" aria-live="polite">
      <p><strong>Captation :</strong> {captation === "en_cours" ? <span className="badge rouge">● en cours</span> : captation === "suspendue" ? <span className="badge orange">suspendue</span> : <span className="badge gris">non démarrée</span>}
        {!compatible && <small> · reconnaissance vocale indisponible sur ce navigateur (utilisez Chrome ou Edge), la saisie de notes reste possible</small>}</p>
      {captation === "en_cours"
        ? <button type="button" onClick={suspendre} className="secondaire">Suspendre la captation</button>
        : <button type="button" onClick={demarrer} disabled={!peutDemarrer}>{captation === "suspendue" ? "Reprendre la captation" : "Démarrer la captation"}</button>}
      {!peutDemarrer && motifBlocage && <p className="info">{motifBlocage}</p>}
      {provisoire && <p className="provisoire"><em>{provisoire}</em></p>}
      {message && <p className="erreur" role="alert">{message}</p>}
    </div>
  );
}
