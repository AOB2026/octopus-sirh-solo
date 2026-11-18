"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import type { Reponse } from "@/lib/assistant-db";
import { demanderAssistantAction, transmettreRhAction } from "@/app/(app)/assistant-actions";

/** Fenêtre de discussion de l'assistant RH. L'historique reste dans la page (rien n'est conservé côté serveur). */
type Message = { de: "moi" | "assistant"; texte?: string; r?: Reponse; question?: string };
const gras = (t: string) => t.split(/(\*\*[^*]+\*\*)/).map((p, i) => (p.startsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>));

export function AssistantRh({ prenom, suggestions, compact = false }: { prenom: string; suggestions: string[]; compact?: boolean }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [saisie, setSaisie] = useState(""), [enCours, demarrer] = useTransition(), [info, setInfo] = useState<{ ok?: string; erreur?: string }>({});
  const fin = useRef<HTMLDivElement>(null);
  useEffect(() => { fin.current?.scrollIntoView({ block: "nearest" }); }, [messages]);
  const poser = (q: string) => {
    const question = q.trim(); if (!question || enCours) return;
    setSaisie(""); setInfo({});
    setMessages((m) => [...m, { de: "moi", texte: question }]);
    demarrer(async () => { const r = await demanderAssistantAction(question); setMessages((m) => [...m, { de: "assistant", r, question }]); });
  };
  const transmettre = (q: string) => demarrer(async () => setInfo(await transmettreRhAction(q)));
  return (
    <section className={`assistant${compact ? " assistant-compact" : " carte"}`} aria-label="Octo, assistant RH">
      <div className="assistant-fil" role="log" aria-live="polite" aria-relevant="additions">
        <div className="bulle assistant-bulle"><p>Bonjour {prenom} ! Je suis Octo. Je réponds sur <strong>votre</strong> situation (congés, RTT, contrat, paie, horaires, heures supplémentaires, visites, formations) et sur la convention collective IDCC 2216. Vos questions ne sont pas conservées.</p></div>
        {messages.map((m, i) => m.de === "moi"
          ? <div key={i} className="bulle moi-bulle"><p><span className="sr-only">Vous : </span>{m.texte}</p></div>
          : <div key={i} className="bulle assistant-bulle"><span className="sr-only">Octo : </span>
              {m.r!.texte.map((t, k) => <p key={k}>{gras(t)}</p>)}
              {m.r!.liens.length > 0 && <p className="boutons">{m.r!.liens.map((l) => <Link key={l.href} href={l.href}>{l.libelle}</Link>)}</p>}
              {m.r!.sources.length > 0 && <p className="sous-titre">Sources : {m.r!.sources.map((s, k) => <span key={s.url}>{k ? " · " : ""}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.libelle}</a></span>)}</p>}
              {m.r!.avertissement && <p className="sous-titre">{m.r!.avertissement}</p>}
              {m.r!.proposerRh && <button type="button" className="secondaire" disabled={enCours} onClick={() => transmettre(m.question!)}>Transmettre ma question à la RH</button>}
              {m.r!.suggestions.length > 0 && i === messages.length - 1 && <div className="puces">{m.r!.suggestions.map((s) => <button key={s} type="button" className="puce" onClick={() => poser(s)}>{s}</button>)}</div>}
            </div>)}
        {enCours && <p className="sous-titre" role="status">Octo cherche…</p>}
        <div ref={fin} />
      </div>
      {info.ok && <p className="succes" role="status">{info.ok}</p>}
      {info.erreur && <p className="erreur" role="alert">{info.erreur}</p>}
      {!messages.length && <div className="puces">{suggestions.map((s) => <button key={s} type="button" className="puce" onClick={() => poser(s)}>{s}</button>)}</div>}
      <form className="assistant-saisie" onSubmit={(e) => { e.preventDefault(); poser(saisie); }}>
        <label htmlFor="question-assistant" className="sr-only">Votre question</label>
        <input id="question-assistant" value={saisie} onChange={(e) => setSaisie(e.target.value)} maxLength={500} placeholder="Posez votre question… (ex. combien de RTT me reste-t-il ?)" autoComplete="off" />
        <button type="submit" disabled={enCours || !saisie.trim()}>Envoyer</button>
      </form>
    </section>
  );
}
