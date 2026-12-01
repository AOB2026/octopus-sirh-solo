import Link from "next/link";
import { notFound } from "next/navigation";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { GtaNav } from "@/components/gta-nav";
import { lireBadgeuse } from "@/lib/badgeuses-db";
import { LIBELLE_STATUT_BADGEUSE, type StatutBadgeuse } from "@/lib/badgeuses";

export const dynamic = "force-dynamic";
const frH = (d: Date | null) => (d ? d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }) : "—");

/** Fiche d'une badgeuse (lot 83). */
export default async function FicheBadgeuse({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const b = await lireBadgeuse(await getDb(), { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, Number((await params).id) || 0);
  if (!b) notFound();
  return (
    <main>
      <GtaNav actif="/gta/badgeuses" role={s.role} />
      <p><Link href="/gta/badgeuses">← Gestion des badgeuses</Link></p>
      <h1>Badgeuse {b.nom}</h1>
      <p><span className="badge gris">Données de démonstration</span></p>
      <dl className="carte fiche">
        <div><dt>Nom</dt><dd>{b.nom}</dd></div>
        <div><dt>Établissement de rattachement</dt><dd><Link href={`/gta/badgeuses?etablissement=${b.etablissementId}`}>{b.etablissement}</Link> ({b.typeSite})</dd></div>
        <div><dt>Statut</dt><dd><span className={`badge ${b.statut === "ACTIVE" ? "vert" : "gris"}`}>{LIBELLE_STATUT_BADGEUSE[b.statut as StatutBadgeuse]}</span></dd></div>
        <div><dt>Dernière synchronisation</dt><dd>{frH(b.derniereSynchronisation)}</dd></div>
      </dl>
    </main>
  );
}
