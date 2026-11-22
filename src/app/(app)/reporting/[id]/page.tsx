import Link from "next/link";
import { notFound } from "next/navigation";
import { lireDefinition, lireParametres, parametresSaisis, type Definition } from "@/lib/reporting";
import { executer, lireRapport } from "@/lib/reporting-db";
import { Constructeur } from "../constructeur";
import { OngletsReporting } from "../onglets";
import { contexte, un, type SP } from "../common";

export const dynamic = "force-dynamic";

export default async function Rapport({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const [{ id }, sp, c] = await Promise.all([params, searchParams, contexte()]);
  const l = await lireRapport(c.db, c.a, Number(id));
  if (!l) notFound();
  const r = l.rapport;
  const def = sp.population !== undefined ? lireDefinition(sp) : (r.definition as Definition);
  const p = lireParametres(sp, c.ref);
  const apercu = un(sp.apercu) ? await executer(c.db, c.a, def, p) : null;
  return (
    <main>
      <p><Link href="/reporting">← Mes rapports</Link></p>
      <h1>{r.titre}</h1>
      <p className="sous-titre">{r.description || "Rapport enregistré"} · {l.proprietaire ? "vous en êtes l'auteur" : "partagé avec vous"}{r.derniereGeneration ? ` · dernier export le ${r.derniereGeneration.toLocaleDateString("fr-FR")}` : ""}</p>
      <OngletsReporting actif="rapport" />
      <p className="info">Les filtres enregistrés sont repris : modifiez-les si besoin, choisissez la date ou la période, puis prévisualisez ou exportez en Excel. <Link href={`/reporting/nouveau?depuis=${r.id}`}>Dupliquer ce rapport</Link></p>
      <Constructeur chemin={`/reporting/${r.id}`} def={def} p={p} saisis={parametresSaisis(sp)} rapport={r} proprietaire={l.proprietaire} titre={un(sp.titre) || r.titre} apercu={apercu} vals={c.vals} dest={c.dest} rh={c.rh} erreur={un(sp.erreur) || undefined} ok={un(sp.ok) || undefined} />
    </main>
  );
}
