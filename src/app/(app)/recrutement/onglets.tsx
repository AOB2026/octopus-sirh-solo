import Link from "next/link";

const ONGLETS = [
  { href: "/recrutement", cle: "pipeline", libelle: "Pipeline" },
  { href: "/recrutement/offres", cle: "offres", libelle: "Offres" },
  { href: "/recrutement/entretiens", cle: "entretiens", libelle: "Entretiens" },
  { href: "/recrutement/statistiques", cle: "stats", libelle: "Statistiques" },
];

export function OngletsRecrutement({ actif }: { actif: string }) {
  return (
    <nav className="onglets" aria-label="Sections du recrutement">
      {ONGLETS.map((o) => <Link key={o.cle} href={o.href} aria-current={o.cle === actif ? "page" : undefined}>{o.libelle}</Link>)}
    </nav>
  );
}
