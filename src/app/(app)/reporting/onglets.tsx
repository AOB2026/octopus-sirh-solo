import Link from "next/link";
export function OngletsReporting({ actif }: { actif: "mes" | "nouveau" | "rapport" }) {
  return (
    <nav className="onglets" aria-label="Reporting">
      <Link href="/reporting" aria-current={actif === "mes" ? "page" : undefined}>Mes rapports</Link>
      <Link href="/reporting/nouveau" aria-current={actif === "nouveau" ? "page" : undefined}>Créer un nouveau rapport</Link>
    </nav>
  );
}
