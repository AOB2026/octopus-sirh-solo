import { STATUTS, type Statut } from "@/lib/tickets";
export function BadgeStatut({ statut }: { statut: string }) {
  const s = STATUTS[statut as Statut];
  return <span className={`badge ${s?.couleur ?? "gris"}`}>{s?.libelle ?? statut}</span>;
}
