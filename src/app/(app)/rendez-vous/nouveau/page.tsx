import Link from "next/link";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { invitables, suggestions } from "@/lib/rdv-db";
import { MODALITES, TYPES_RDV, heureParis, versHeureParis } from "@/lib/rdv";
import { FormulaireAction } from "@/components/formulaire-action";
import { ChoixCreneaux } from "../creneaux";
import { creerRdvAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function NouveauRdv({ searchParams }: { searchParams: Promise<{ duree?: string }> }) {
  const s = await exigerRole("MANAGER", "RH_ADMIN"), db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const duree = [30, 45, 60, 90, 120].includes(Number((await searchParams).duree)) ? Number((await searchParams).duree) : 60;
  const personnes = await invitables(db, a);
  const sug = (await suggestions(db, a, duree)).map((c) => ({ valeur: versHeureParis(c.debut), libelle: `${heureParis(c.debut)}-${heureParis(c.fin)}`, jour: c.debut.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", weekday: "short", day: "numeric", month: "short" }) }));
  return (
    <main>
      <p><Link href="/rendez-vous">← Rendez-vous</Link></p>
      <h1>Proposer un rendez-vous</h1>
      <form method="get" className="filtres" aria-label="Durée"><label>Durée<select name="duree" defaultValue={duree}>{[30, 45, 60, 90, 120].map((d) => <option key={d} value={d}>{d} min</option>)}</select></label><button type="submit" className="secondaire">Recalculer les créneaux libres</button></form>
      <FormulaireAction action={creerRdvAction} bouton="Envoyer la proposition" className="carte formulaire large">
        <input type="hidden" name="duree" value={duree} />
        <div className="deux-colonnes">
          <label>Objet<input name="titre" required maxLength={120} placeholder="Point mensuel, entretien RH…" /></label>
          <label>Type<select name="type" defaultValue="rh">{Object.entries(TYPES_RDV).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Modalité<select name="modalite" defaultValue="sur_place">{Object.entries(MODALITES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Lieu (sur place)<input name="lieu" maxLength={200} placeholder="Salle de réunion 2" /></label>
          <label>Lien de visio (facultatif)<input name="lienVisio" type="url" placeholder="Vide = lien Jitsi Meet créé automatiquement ; ou collez un lien Teams/Zoom" /></label>
          <label>Organisation<select name="mode" defaultValue="individuel"><option value="individuel">Un rendez-vous par personne (chacun réserve son créneau)</option><option value="collectif">Un rendez-vous commun (les invités votent, vous choisissez)</option></select></label>
        </div>
        <fieldset><legend>Participants ({personnes.length} possibles)</legend>
          {personnes.length === 0 ? <p>Personne à convoquer dans votre périmètre.</p> : <div className="liste-cases">{personnes.map((p) => <label key={p.id} className="case"><input type="checkbox" name="participants" value={p.id} /> {p.prenom} {p.nom} <small>· {p.poste}</small></label>)}</div>}
        </fieldset>
        <ChoixCreneaux suggestions={sug} />
        <label>Message (facultatif)<textarea name="message" rows={3} maxLength={1000} placeholder="Ordre du jour, documents à préparer…" /></label>
      </FormulaireAction>
    </main>
  );
}
