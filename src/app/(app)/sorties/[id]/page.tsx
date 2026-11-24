import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { collaborateurs } from "@/db/schema";
import { exigerRole } from "@/lib/session";
import { getDateReference } from "@/lib/parametres";
import { checklistDepart } from "@/lib/offboarding-db";
import { avancement, CATEGORIES_TACHE, procedureSortie } from "@/lib/offboarding";
import { ancienneteEnMois, frDate } from "@/lib/gta";
import { csp } from "@/lib/organisation";
import { ChecklistParCategorie } from "../checklist";

export const dynamic = "force-dynamic";

/** Lot 70 : démarche, délais et checklist d'offboarding d'une sortie. */
export default async function Sortie({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigerRole("RH_ADMIN");
  const id = Number((await params).id), db = await getDb();
  const [c] = Number.isInteger(id) ? await db.select().from(collaborateurs).where(eq(collaborateurs.idCollaborateur, id)) : [];
  if (!c || !c.dateSortie) notFound();
  const ref = (await getDateReference(db)).date;
  const taches = await checklistDepart(db, { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role }, id);
  const proc = procedureSortie(c.motifSortie ?? "Autre", csp(c.niveauClassification), ancienneteEnMois(c.dateEmbauche, c.dateSortie));
  const av = avancement(taches, ref);
  return (
    <main>
      <p><Link href="/sorties">← Sorties</Link></p>
      <h1>Sortie de {c.prenom} {c.nom}</h1>
      <div className="signature-resume">
        <div><span>Motif</span><strong>{c.motifSortie ?? "—"}</strong></div>
        <div><span>Date de sortie</span><strong>{frDate(c.dateSortie)}</strong></div>
        <div><span>Catégorie</span><strong>{csp(c.niveauClassification)}</strong></div>
        <div><span>Contrat</span><strong>{c.typeContrat}</strong></div>
        <div><span>Checklist</span><strong>{av.faites}/{av.total} · {av.pct} %{av.enRetard ? ` · ${av.enRetard} en retard` : ""}</strong></div>
      </div>
      <section className="carte procedure-sortie" aria-labelledby="t-demarche">
        <h2 id="t-demarche">Démarche et délais</h2>
        <p>{proc.resume}</p>
        <div className="deux-colonnes">
          <div><h3>Démarche</h3><ol className="etapes-demarche">{proc.demarche.map((x) => <li key={x}>{x}</li>)}</ol></div>
          <div><h3>Délais à respecter</h3><dl className="delais">{proc.delais.map((x) => <div key={x.libelle}><dt>{x.libelle}</dt><dd>{x.valeur}</dd></div>)}</dl></div>
        </div>
        <p className="discret">Contenu indicatif (Code du travail, convention collective IDCC 2216), à faire valider par un juriste.</p>
      </section>
      <section aria-labelledby="t-check">
        <h2 id="t-check">Checklist d&apos;offboarding</h2>
        <ChecklistParCategorie categories={CATEGORIES_TACHE} idCollaborateur={id} dateRef={ref} taches={taches.map((t) => ({ id: t.id, libelle: t.libelle, responsable: t.responsable, echeance: t.echeance, fait: t.fait, editable: true, categorie: t.categorie }))} />
      </section>
      <p className="boutons"><Link className="btn secondaire" href={`/collaborateurs/${id}`}>Ouvrir le dossier</Link> <Link className="btn secondaire" href={`/paie/solde/${id}`}>Solde de tout compte</Link></p>
    </main>
  );
}
