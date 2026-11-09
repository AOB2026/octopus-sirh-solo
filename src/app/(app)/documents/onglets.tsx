import Link from "next/link";

export function OngletsDocuments({ actif }: { actif: "bibliotheque" | "generer" | "modeles" }) {
  const l = [["bibliotheque", "/documents", "Bibliothèque"], ["generer", "/documents/generer", "Générer des courriers"], ["modeles", "/documents/modeles", "Modèles"]] as const;
  return <nav className="onglets" aria-label="Centre de documents">{l.map(([k, href, t]) => <Link key={k} href={href} aria-current={actif === k ? "page" : undefined}>{t}</Link>)}</nav>;
}
