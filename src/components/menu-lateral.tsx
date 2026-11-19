"use client";
import { useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Icone } from "./icones";
import { basculerFavoriAction, basculerGroupeAction } from "@/app/(app)/preferences-actions";

/**
 * Menu latéral (lot 44) : catégories repliables (bouton à l'en-tête, état mémorisé dans le profil) et modules favoris,
 * remontés dans une catégorie « Favoris » en tête de menu. Les étoiles sont des boutons accessibles (aria-pressed).
 */
export type EntreeMenu = { href: string; libelle: string; icone: string; badge?: { n: number; label: string; classe: string }; sous?: { href: string; libelle: string }[] };
export type GroupeMenu = { id: string; titre: string; entrees: EntreeMenu[] };
type Props = { groupes: GroupeMenu[]; favoris: string[]; replies: string[]; libelles: { favoris: string; ajouter: string; retirer: string; replier: string; deplier: string } };

export function MenuLateral({ groupes, favoris, replies, libelles }: Props) {
  const chemin = usePathname();
  // État local (et non optimiste) : le menu reflète immédiatement le choix et le garde, même si la mise en page n'est pas rechargée.
  const [favs, majFavs] = useState(favoris);
  const [rep, majRep] = useState(replies);
  const toutes = groupes.flatMap((g) => g.entrees);
  const lesFavoris = favs.map((h) => toutes.find((e) => e.href === h)).filter((e): e is EntreeMenu => !!e);
  const basculerFav = (href: string) => { majFavs((f) => (f.includes(href) ? f.filter((x) => x !== href) : [...f, href])); void basculerFavoriAction(href); };
  const basculerGrp = (id: string) => { majRep((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id])); void basculerGroupeAction(id); };
  const lien = (e: EntreeMenu, prefixe: string) => {
    const actif = chemin === e.href || chemin.startsWith(e.href + "/");
    const fav = favs.includes(e.href);
    return (
      <div key={prefixe + e.href} className="menu-ligne">
        <Link href={e.href} aria-current={actif ? "page" : undefined}>
          <Icone nom={e.icone} /><span>{e.libelle}</span>
          {e.badge && e.badge.n > 0 && <span className={e.badge.classe} aria-label={e.badge.label}>{e.badge.n}</span>}
        </Link>
        <button type="button" className={`etoile${fav ? " active" : ""}`} aria-pressed={fav} aria-label={`${fav ? libelles.retirer : libelles.ajouter} : ${e.libelle}`} title={fav ? libelles.retirer : libelles.ajouter} onClick={() => basculerFav(e.href)}>{fav ? "★" : "☆"}</button>
        {e.sous && e.sous.length > 0 && <ul className="sous-menu">{e.sous.map((x) => <li key={x.href}><Link href={x.href} aria-current={chemin === x.href ? "page" : undefined}>{x.libelle}</Link></li>)}</ul>}
      </div>
    );
  };
  const groupe = (id: string, titre: string, entrees: EntreeMenu[], prefixe: string) => {
    const ferme = rep.includes(id);
    return (
      <div key={id} className="menu-bloc">
        <button type="button" className="menu-groupe bascule-groupe" aria-expanded={!ferme} aria-controls={`groupe-${id}`} onClick={() => basculerGrp(id)} title={ferme ? libelles.deplier : libelles.replier}>
          <span>{titre}</span><span aria-hidden="true">{ferme ? "▸" : "▾"}</span>
        </button>
        <div id={`groupe-${id}`} hidden={ferme}>{entrees.map((e) => lien(e, prefixe))}</div>
      </div>
    );
  };
  return (
    <nav aria-label="Navigation principale">
      {lesFavoris.length > 0 && groupe("favoris", libelles.favoris, lesFavoris, "f")}
      {groupes.map((g) => groupe(g.id, g.titre, g.entrees, ""))}
    </nav>
  );
}
