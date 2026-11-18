"use client";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { basculerVoletAction } from "@/app/(app)/preferences-actions";

type Vignette = { titre: string; detail: string; href: string; etiquette: string };
type Planning = { date: string; libelle: string; lignes: string[] }[];

/** Une bulle à vignettes défilantes : rotation automatique (pause au survol, au focus et si l'utilisateur limite les animations), boutons précédent / suivant. */
function Bulle({ id, titre, elements, vide, lienTout }: { id: string; titre: string; elements: Vignette[]; vide: string; lienTout: { href: string; libelle: string } }) {
  const [i, setI] = useState(0);
  const [pause, setPause] = useState(false);
  const n = elements.length;
  useEffect(() => {
    if (n < 2 || pause) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % n), 6000);
    return () => clearInterval(t);
  }, [n, pause]);
  const e = n ? elements[i % n] : null;
  return (
    <section className="bulle-volet" id={`bulle-${id}`} aria-labelledby={`titre-${id}`} aria-roledescription="carrousel"
      onMouseEnter={() => setPause(true)} onMouseLeave={() => setPause(false)} onFocus={() => setPause(true)} onBlur={() => setPause(false)}>
      <h2 id={`titre-${id}`}>{titre}</h2>
      {e ? (
        <div className="vignette" aria-live={pause ? "polite" : "off"}>
          <span className="etiquette">{e.etiquette}</span>
          <Link href={e.href} className="vignette-titre">{e.titre}</Link>
          <p>{e.detail}</p>
        </div>
      ) : <p className="discret">{vide}</p>}
      <div className="vignette-nav">
        {n > 1 && <>
          <button type="button" className="icone-bouton" onClick={() => setI((x) => (x - 1 + n) % n)} aria-label={`${titre} : élément précédent`}>‹</button>
          <span className="discret">{(i % n) + 1} / {n}</span>
          <button type="button" className="icone-bouton" onClick={() => setI((x) => (x + 1) % n)} aria-label={`${titre} : élément suivant`}>›</button>
        </>}
        <Link href={lienTout.href} className="lien-tout">{lienTout.libelle}</Link>
      </div>
    </section>
  );
}

export function VoletDroit({ ouvert: initial, ce, planning, actualites, libelles }: { ouvert: boolean; ce: Vignette[]; planning: Planning; actualites: Vignette[]; libelles: { ce: string; planning: string; actus: string; replier: string; deplier: string; aide: string } }) {
  const [ouvert, setOuvert] = useState(initial);
  const [, demarrer] = useTransition();
  const basculer = () => { setOuvert((o) => !o); demarrer(() => basculerVoletAction()); };
  return (
    <aside className={`volet-droit${ouvert ? "" : " replie"}`} aria-label="Volet d'informations">
      <button type="button" className="volet-bascule" onClick={basculer} aria-expanded={ouvert} aria-controls="volet-contenu" title={ouvert ? libelles.replier : libelles.deplier}>
        <span aria-hidden="true">{ouvert ? "›" : "‹"}</span><span className="sr-only">{ouvert ? libelles.replier : libelles.deplier}</span>
      </button>
      {!ouvert && <Link href="/bien-etre" className="volet-aide-mini" aria-label={libelles.aide} title={libelles.aide}>♥</Link>}
      <div id="volet-contenu" hidden={!ouvert}>
        <section className="bulle-volet bulle-aide" aria-labelledby="titre-aide">
          <h2 id="titre-aide">{libelles.aide}</h2>
          <p>Stress, épuisement, harcèlement : vous n&apos;êtes pas seul(e). Écoute 24 h/24 au <a href="tel:3114">3114</a>.</p>
          <div className="vignette-nav"><Link href="/bien-etre" className="lien-tout">Trouver de l&apos;aide ou alerter la RH</Link></div>
        </section>
        <section className="bulle-volet" aria-labelledby="titre-planning">
          <h2 id="titre-planning">{libelles.planning}</h2>
          {planning.length === 0 ? <p className="discret">Pas de planning pour ce compte.</p> : planning.map((p) => (
            <Link key={p.date} href={`/gta/journee?d=${p.date}`} className="jour-planning">
              <strong>{p.libelle}</strong>
              {p.lignes.map((l) => <span key={l}>{l}</span>)}
            </Link>
          ))}
          <div className="vignette-nav"><Link href="/calendrier" className="lien-tout">Mon calendrier</Link></div>
        </section>
        <Bulle id="actus" titre={libelles.actus} elements={actualites} vide="Aucune actualité : vérifiez vos abonnements dans les paramètres." lienTout={{ href: "/actualites", libelle: "Toutes les actualités" }} />
        <Bulle id="ce" titre={libelles.ce} elements={ce} vide="Aucune offre en cours." lienTout={{ href: "/ce", libelle: "Toutes les offres" }} />
      </div>
    </aside>
  );
}
