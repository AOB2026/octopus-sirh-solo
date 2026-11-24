"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Icone } from "./icones";
import { basculerFavoriAction, basculerGroupeAction } from "@/app/(app)/preferences-actions";

/**
 * Menu latéral (lot 44) : catégories repliables (bouton à l'en-tête, état mémorisé dans le profil) et modules favoris,
 * remontés dans une catégorie « Favoris » en tête de menu. Les étoiles sont des boutons accessibles (aria-pressed).
 */
export type EntreeMenu = { href: string; libelle: string; icone: string; badge?: { n: number; label: string; classe: string }; sous?: { href: string; libelle: string }[] };
export type GroupeMenu = { id: string; titre: string; icone?: string; entrees: EntreeMenu[] };
type Props = { groupes: GroupeMenu[]; favoris: string[]; replies: string[]; libelles: { favoris: string; ajouter: string; retirer: string; replier: string; deplier: string } };

export function MenuLateral({ groupes, favoris, replies, libelles }: Props) {
  const chemin = usePathname(), router = useRouter();
  // Lot 71 : sur téléphone, le menu se referme dès qu'une page est choisie
  const fermerMobile = () => { const b = document.getElementById("bascule-menu") as HTMLInputElement | null; if (b) b.checked = false; };
  useEffect(fermerMobile, [chemin]);
  const [q, setQ] = useState("");
  // État local (et non optimiste) : le menu reflète immédiatement le choix et le garde, même si la mise en page n'est pas rechargée.
  const [favs, majFavs] = useState(favoris);
  const [rep, majRep] = useState(replies);
  const toutes = groupes.flatMap((g) => g.entrees);
  const lesFavoris = favs.map((h) => toutes.find((e) => e.href === h)).filter((e): e is EntreeMenu => !!e);
  const basculerFav = (href: string) => { majFavs((f) => (f.includes(href) ? f.filter((x) => x !== href) : [...f, href])); void basculerFavoriAction(href); };
  const basculerGrp = (id: string) => { majRep((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id])); void basculerGroupeAction(id); };
  const chem = (h: string) => h.split("?")[0];
  const dedans = (e: EntreeMenu) => chemin === chem(e.href) || chemin.startsWith(chem(e.href) + "/") || !!e.sous?.some((x) => chemin === chem(x.href) || chemin.startsWith(chem(x.href) + "/"));
  // Sous-arbres : ouverts si l'on est dans la fonctionnalité ou s'ils sont courts, puis selon le choix de l'utilisateur
  const [ouverts, majOuverts] = useState<Record<string, boolean>>({});
  const estOuvert = (e: EntreeMenu) => ouverts[e.href] ?? (dedans(e) || (e.sous?.length ?? 0) <= 2);
  const lien = (e: EntreeMenu, prefixe: string) => {
    const actif = chemin === chem(e.href) || chemin.startsWith(chem(e.href) + "/");
    const fav = favs.includes(e.href), sous = e.sous && e.sous.length > 0, ouvert = sous && estOuvert(e);
    const idSous = `sous-${prefixe}${e.href.replace(/[^a-z0-9]/gi, "-")}`;
    return (
      <div key={prefixe + e.href} className={`menu-ligne${sous ? " a-sous" : ""}${dedans(e) ? " dans" : ""}`}>
        <Link href={e.href} onClick={fermerMobile} aria-current={actif && !e.sous?.some((x) => chem(x.href) !== chem(e.href) && chemin.startsWith(chem(x.href))) ? "page" : undefined}>
          <Icone nom={e.icone} /><span>{e.libelle}</span>
          {e.badge && e.badge.n > 0 && <span className={e.badge.classe} aria-label={e.badge.label}>{e.badge.n}</span>}
        </Link>
        {sous && <button type="button" className={`deplier-sous${ouvert ? " ouvert" : ""}`} aria-expanded={!!ouvert} aria-controls={idSous} aria-label={`${ouvert ? libelles.replier : libelles.deplier} : ${e.libelle}`} onClick={() => majOuverts((o) => ({ ...o, [e.href]: !ouvert }))}><Icone nom="chevron" taille={14} /></button>}
        <button type="button" className={`etoile${fav ? " active" : ""}`} aria-pressed={fav} aria-label={`${fav ? libelles.retirer : libelles.ajouter} : ${e.libelle}`} title={fav ? libelles.retirer : libelles.ajouter} onClick={() => basculerFav(e.href)}>{fav ? "★" : "☆"}</button>
        {sous && <ul className="sous-menu" id={idSous} hidden={!ouvert}>{e.sous!.map((x) => <li key={x.href}><Link href={x.href} onClick={fermerMobile} aria-current={!x.href.includes("?") && chemin === x.href ? "page" : undefined}>{x.libelle}</Link></li>)}</ul>}
      </div>
    );
  };
  const groupe = (id: string, titre: string, entrees: EntreeMenu[], prefixe: string, icone?: string) => {
    const ferme = rep.includes(id), actif = entrees.some(dedans);
    return (
      <div key={id} className={`menu-bloc${actif ? " actif" : ""}`}>
        <button type="button" className="menu-groupe bascule-groupe" aria-expanded={!ferme} aria-controls={`groupe-${id}`} onClick={() => basculerGrp(id)} title={ferme ? libelles.deplier : libelles.replier}>
          {icone && <Icone nom={icone} taille={16} />}<span>{titre}</span><span className={`chevron-groupe${ferme ? "" : " ouvert"}`} aria-hidden="true"><Icone nom="chevron" taille={13} /></span>
        </button>
        <div id={`groupe-${id}`} className="menu-arbre" hidden={ferme}>{entrees.map((e) => lien(e, prefixe))}</div>
      </div>
    );
  };
  // Recherche dans le menu : fonctionnalités et sous-pages, sans tenir compte des accents ni des majuscules
  const n = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const cible = n(q.trim());
  const resultats = !cible ? [] : groupes.flatMap((g) => g.entrees.flatMap((e) => [
    { href: e.href, libelle: e.libelle, icone: e.icone, chemin: g.titre, cle: `${e.libelle} ${g.titre}` },
    ...(e.sous ?? []).map((x) => ({ href: x.href, libelle: x.libelle, icone: e.icone, chemin: `${g.titre} › ${e.libelle}`, cle: `${x.libelle} ${e.libelle}` })),
  ])).filter((r) => n(r.cle).includes(cible)).sort((a, b) => Number(!n(a.libelle).startsWith(cible)) - Number(!n(b.libelle).startsWith(cible))).slice(0, 12);
  return (
    <nav aria-label="Navigation principale">
      <div className="recherche-menu" role="search">
        <Icone nom="loupe" taille={15} />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Trouver une fonctionnalité…" aria-label="Trouver une fonctionnalité dans le menu"
          onKeyDown={(e) => { if (e.key === "Enter" && resultats[0]) { e.preventDefault(); setQ(""); fermerMobile(); router.push(resultats[0].href); } if (e.key === "Escape") setQ(""); }} />
      </div>
      {q.trim() ? (
        <div className="resultats-menu" aria-live="polite">
          {resultats.length === 0 ? <p className="aucun-resultat">Aucune fonctionnalité trouvée.</p> : <ul>{resultats.map((r) => (
            <li key={r.href + r.libelle}><Link href={r.href} onClick={() => { setQ(""); fermerMobile(); }}><Icone nom={r.icone} /><span><strong>{r.libelle}</strong><small>{r.chemin}</small></span></Link></li>))}</ul>}
        </div>
      ) : <>
        {lesFavoris.length > 0 && groupe("favoris", libelles.favoris, lesFavoris, "f", "etoile")}
        {groupes.map((g) => groupe(g.id, g.titre, g.entrees, "", g.icone))}
      </>}
    </nav>
  );
}
