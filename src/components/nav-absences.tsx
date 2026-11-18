import Link from "next/link";

/** Arborescence Absences (lot 49) : « Mes absences » et « Absences de mon équipe ». */
export function NavAbsences({ actif, role }: { actif: "moi" | "equipe"; role: string }) {
  if (role === "COLLABORATEUR") return null;
  return (
    <nav className="onglets" aria-label="Absences">
      <Link href="/absences" aria-current={actif === "moi" ? "page" : undefined}>Mes absences</Link>
      <Link href="/equipe" aria-current={actif === "equipe" ? "page" : undefined}>{role === "RH_ADMIN" ? "Absences de l'entreprise" : "Absences de mon équipe"}</Link>
    </nav>
  );
}
