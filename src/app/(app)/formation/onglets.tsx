import Link from "next/link";
import type { Role } from "@/lib/session";

const ONGLETS = [
  { href: "/formation", cle: "catalogue", libelle: "Catalogue" },
  { href: "/formation/inscriptions", cle: "inscriptions", libelle: "Inscriptions" },
  { href: "/formation/habilitations", cle: "habilitations", libelle: "Habilitations" },
  { href: "/formation/bilan", cle: "bilan", libelle: "Bilan annuel", roles: ["RH_ADMIN"] as Role[] },
];

export function OngletsFormation({ actif, role, badges = {} }: { actif: string; role: Role; badges?: Record<string, number> }) {
  return (
    <nav className="onglets" aria-label="Sections de la formation">
      {ONGLETS.filter((o) => !o.roles || o.roles.includes(role)).map((o) => (
        <Link key={o.cle} href={o.href} aria-current={o.cle === actif ? "page" : undefined}>{o.libelle}{badges[o.cle] ? <> <span className="badge rouge">{badges[o.cle]}</span></> : null}</Link>
      ))}
    </nav>
  );
}
