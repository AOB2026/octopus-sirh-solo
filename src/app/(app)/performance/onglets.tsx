import Link from "next/link";
import type { Role } from "@/lib/session";

const ONGLETS = [
  { href: "/performance", cle: "entretiens", libelle: "Mes entretiens" },
  { href: "/performance/objectifs", cle: "objectifs", libelle: "Objectifs" },
  { href: "/performance/talents", cle: "talents", libelle: "Matrice 9-box", roles: ["RH_ADMIN", "MANAGER"] as Role[] },
  { href: "/performance/campagnes", cle: "campagnes", libelle: "Campagnes", roles: ["RH_ADMIN"] as Role[] },
];

export function OngletsPerformance({ actif, role, badges = {} }: { actif: string; role: Role; badges?: Record<string, number> }) {
  return (
    <nav className="onglets" aria-label="Sections des entretiens et de la performance">
      {ONGLETS.filter((o) => !o.roles || o.roles.includes(role)).map((o) => (
        <Link key={o.cle} href={o.href} aria-current={o.cle === actif ? "page" : undefined}>{o.libelle}{badges[o.cle] ? <> <span className="badge rouge">{badges[o.cle]}</span></> : null}</Link>
      ))}
    </nav>
  );
}
