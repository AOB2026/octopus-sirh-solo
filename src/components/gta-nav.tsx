import Link from "next/link";

/** Onglets de la GTA Distribution (lots 37 à 41). Le salarié ne voit que ses temps. */
export function GtaNav({ actif, role }: { actif: string; role: string }) {
  const onglets: [string, string, boolean][] = [
    ["/gta", "Tableau de bord", role !== "COLLABORATEUR"],
    ["/gta/journee", "Journée salarié", true],
    ["/gta/saisie-masse", "Saisie en masse", role !== "COLLABORATEUR"],
    ["/gta/compteurs", "Compteurs", true],
    ["/gta/periodes", "Anomalies, validation et clôture", role !== "COLLABORATEUR"],
    ["/gta/badgeuses", "Gestion des badgeuses", role === "RH_ADMIN"],
    ["/paie/regles?categorie=temps", "Règles GTA", role === "RH_ADMIN"],
  ];
  return (
    <nav className="onglets" aria-label="Gestion des temps">
      {onglets.filter((o) => o[2]).map(([href, lib]) => <Link key={href} href={href} aria-current={actif === href ? "page" : undefined} className={actif === href ? "actif" : undefined}>{lib}</Link>)}
    </nav>
  );
}
