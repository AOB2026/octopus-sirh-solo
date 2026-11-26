"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Navigation de la paie (lot 75) : 4 onglets au lieu d'une douzaine de liens, puis les pages de l'onglet actif. */
const GROUPES: { titre: string; liens: [string, string][]; autres?: RegExp }[] = [
  { titre: "Mois en cours", liens: [["/paie", "Tableau de bord"], ["/paie/variables", "Saisie des variables"]], autres: /^\/paie\/(\d+|solde)(\/|$)/ },
  { titre: "Contrôles", liens: [["/paie/ecarts", "Écarts M / M-1"], ["/paie/anomalies", "Anomalies"], ["/paie/minima", "Minima conventionnels"]] },
  { titre: "Analyses", liens: [["/paie/datalab", "DataLab"], ["/paie/masse", "Masse salariale"], ["/paie/simulateur", "Simulateur brut / net"]] },
  { titre: "Paramétrage", liens: [["/paie/dossiers", "Dossiers de paie"], ["/paie/retenues", "Retenues sur salaire"], ["/paie/regles", "Règles"], ["/paie/reglementaire", "Paie complète"], ["/paie/parametres", "Paie simplifiée"]] },
];
const actif = (chemin: string, href: string) => (href === "/paie" ? chemin === "/paie" : chemin === href || chemin.startsWith(href + "/"));

export function OngletsPaie() {
  const chemin = usePathname() ?? "/paie";
  const groupe = GROUPES.find((g) => g.liens.some(([h]) => actif(chemin, h)) || g.autres?.test(chemin)) ?? GROUPES[0];
  return (
    <div className="nav-paie">
      <nav className="onglets" aria-label="Rubriques de la paie">
        {GROUPES.map((g) => <Link key={g.titre} href={g.liens[0][0]} aria-current={g === groupe ? "page" : undefined}>{g.titre}</Link>)}
      </nav>
      <nav className="sous-onglets" aria-label={`Pages : ${groupe.titre}`}>
        {groupe.liens.map(([h, l]) => <Link key={h} href={h} aria-current={actif(chemin, h) ? "page" : undefined}>{l}</Link>)}
      </nav>
    </div>
  );
}
