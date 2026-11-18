import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { paieBulletins } from "@/db/schema";
import { calculerPeriode } from "@/lib/paie-reg-db";
import { libelleMois } from "@/lib/paie";
import type { ResultatReg } from "@/lib/paie-reglementaire";
import { FormulaireAction } from "@/components/formulaire-action";
import { enregistrerAgent } from "../../../../paie-reg-actions";
import { ApercuBulletin, Controles } from "../../../apercu";
import { CalendrierBulletin } from "@/components/calendrier-bulletin";
import type { CalendrierPaie } from "@/lib/calendrier-paie";

const n = (x: number | null) => (x === null || x === 0 ? "" : String(x).replace(".", ","));
const NATURES: [string, string][] = [["gain_soumis", "Gain soumis à cotisations (prime…)"], ["gain_non_soumis", "Gain non soumis (frais, remboursement)"], ["retenue_brute", "Retenue sur le brut"], ["retenue_nette", "Retenue sur le net (acompte, saisie)"], ["avantage_nature", "Avantage en nature"]];

export default async function SaisieAgent({ params }: { params: Promise<{ id: string; idc: string }> }) {
  await exigerRole("RH_ADMIN");
  const { id: sid, idc: sidc } = await params;
  const id = Number(sid), idc = Number(sidc);
  if (!Number.isInteger(id) || !Number.isInteger(idc)) notFound();
  const db = await getDb();
  const calc = await calculerPeriode(db, id, undefined, [idc]);
  if (!calc || calc.periode.moteur !== "complet" || calc.lignes.length === 0) notFound();
  const { periode: p } = calc, l = calc.lignes[0];
  const validee = p.statut === "validee";
  const [b] = validee ? await db.select().from(paieBulletins).where(and(eq(paieBulletins.idPeriode, id), eq(paieBulletins.idCollaborateur, idc))) : [];
  const resultat = (validee && b?.detail ? (b.detail as ResultatReg) : l.resultat);
  const v = l.variables;
  const lignes = [...v.lignes, ...Array(6).fill(null)].slice(0, 6);
  return (
    <main>
      <p><Link href={`/paie/${id}`}>← Retour à la période</Link></p>
      <h1>{l.c.prenom} {l.c.nom} · {libelleMois(p.annee, p.mois)}</h1>
      <p className="sous-titre">{l.c.intitulePoste} · {l.c.typeContrat} · salaire de base {Number(l.c.salaireBrutMensuel).toLocaleString("fr-FR")} € · taux de temps {Number(l.c.tauxTempsTravail) * 100} % · catégorie {l.categorie.replace("_", "-")}. <Link href={`/paie/dossiers/${idc}`}>Dossier de paie</Link></p>
      {validee && b?.idDocument && <p className="boutons"><a href={`/api/documents/${b.idDocument}`}>Télécharger le bulletin (PDF)</a></p>}
      {!validee && <><h2>Contrôles</h2><Controles controles={l.controles} /></>}
      {!validee && (
        <FormulaireAction action={enregistrerAgent} bouton="Enregistrer et recalculer">
          <input type="hidden" name="idPeriode" value={id} /><input type="hidden" name="idCollaborateur" value={idc} />
          <h2>Variables du mois</h2>
          <h3>Heures</h3>
          <div className="deux-colonnes">
            <label>Heures supplémentaires à 25 %<input name="hs25" inputMode="decimal" defaultValue={n(v.hs25)} /></label>
            <label>Heures supplémentaires à 50 %<input name="hs50" inputMode="decimal" defaultValue={n(v.hs50)} /></label>
            <label>Heures complémentaires à 10 % (temps partiel)<input name="hc10" inputMode="decimal" defaultValue={n(v.hc10)} /></label>
            <label>Heures complémentaires à 25 %<input name="hc25" inputMode="decimal" defaultValue={n(v.hc25)} /></label>
          </div>
          <h3>Absences</h3>
          <div className="deux-colonnes">
            <label>Jours d'absence non rémunérée (ouvrés)<input name="absNonRemJours" inputMode="decimal" defaultValue={n(v.absNonRemJours)} /></label>
            <label>Maladie : jours ouvrés d'absence<input name="maladieJoursOuvres" inputMode="decimal" defaultValue={n(v.maladie.joursOuvres)} /></label>
            <label>Maladie : jours indemnisés par la Sécurité sociale<input name="maladieJoursIndemnises" inputMode="decimal" defaultValue={n(v.maladie.joursIndemnises)} /></label>
            <label>Maladie : jours de carence<input name="maladieCarence" inputMode="decimal" defaultValue={n(v.maladie.joursCarence)} /></label>
            <label>Maintien de salaire employeur (%) <span className="sous-titre">vide = taux paramétré</span><input name="maladieMaintienPct" inputMode="decimal" defaultValue={v.maladie.maintienPct === null ? "" : String(v.maladie.maintienPct).replace(".", ",")} /></label>
          </div>
          <h3>Lignes ponctuelles</h3>
          <p className="sous-titre">Prime exceptionnelle, remboursement de frais, acompte, saisie… (6 lignes maximum, montant toujours positif ; la nature détermine le sens).</p>
          {lignes.map((x, i) => (
            <div className="deux-colonnes" key={i}>
              <label>Nature<select name={`ligneNature${i}`} defaultValue={x?.nature ?? "gain_soumis"}>{NATURES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
              <label>Libellé<input name={`ligneLibelle${i}`} maxLength={80} defaultValue={x?.libelle ?? ""} /></label>
              <label>Montant (€)<input name={`ligneMontant${i}`} inputMode="decimal" defaultValue={x ? n(x.montant) : ""} /></label>
            </div>
          ))}
          <label>Commentaire interne<textarea name="commentaire" rows={2} maxLength={500} defaultValue={v.commentaire} /></label>
          <label className="case"><input type="checkbox" name="verifie" defaultChecked={v.verifie} /> Bulletin vérifié</label>
        </FormulaireAction>
      )}
      {l.elements.length > 0 && !validee && <p className="sous-titre">Éléments récurrents appliqués : {l.elements.map((e) => e.libelle).join(", ")}.</p>}
      <h2>{validee ? "Bulletin validé" : "Aperçu du bulletin"}</h2>
      <ApercuBulletin r={resultat} />
      <h3>Calendrier et compteurs</h3>
      <CalendrierBulletin cal={(validee ? (b?.detail as { calendrier?: CalendrierPaie } | null)?.calendrier : undefined) ?? l.calendrier} />
    </main>
  );
}
