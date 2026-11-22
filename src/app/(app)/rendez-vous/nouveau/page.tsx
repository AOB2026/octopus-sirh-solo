import Link from "next/link";
import { getDb } from "@/db";
import { exigerRole } from "@/lib/session";
import { indisponibles, invitables, suggestions } from "@/lib/rdv-db";
import { MODALITES, TYPES_RDV, heureParis, versHeureParis } from "@/lib/rdv";
import { FormulaireAction } from "@/components/formulaire-action";
import { LiensRdv, ParticipantsEtCreneaux } from "../participants-creneaux";
import { creerRdvAction } from "../actions";

export const dynamic = "force-dynamic";
const PRESETS = [15, 30, 45, 60, 90, 120];
const ORGANISATIONS = [
  { valeur: "individuel", titre: "Individuel", detail: "Un rendez-vous par personne · chacun réserve son créneau" },
  { valeur: "collectif", titre: "Collectif", detail: "Un rendez-vous commun · les invités votent, vous choisissez" },
  { valeur: "impose", titre: "Imposé", detail: "Un seul créneau · confirmé d'office, sans vote" },
];

export default async function NouveauRdv({ searchParams }: { searchParams: Promise<{ duree?: string }> }) {
  const s = await exigerRole("MANAGER", "RH_ADMIN"), db = await getDb();
  const a = { idUtilisateur: s.idUtilisateur, idCollaborateur: s.idCollaborateur, role: s.role };
  const saisie = Math.round(Number((await searchParams).duree));
  const duree = saisie >= 15 && saisie <= 240 ? saisie : 60;
  const personnes = await invitables(db, a);
  const brut = await suggestions(db, a, duree);
  const ko = await indisponibles(db, personnes.map((p) => p.id), brut);
  const sug = brut.map((c, i) => ({ valeur: versHeureParis(c.debut), libelle: `${heureParis(c.debut)}-${heureParis(c.fin)}`, jour: c.debut.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", weekday: "short", day: "numeric", month: "short" }), indispo: ko[i] }));
  return (
    <main className="page-large">
      <p><Link href="/rendez-vous">← Rendez-vous</Link></p>
      <h1>Proposer un rendez-vous</h1>
      <form method="get" className="filtres" aria-label="Durée">
        <label>Durée (minutes)<input type="number" name="duree" min={15} max={240} step={5} defaultValue={duree} list="durees-rdv" /></label>
        <datalist id="durees-rdv">{PRESETS.map((d) => <option key={d} value={d} />)}</datalist>
        <button type="submit" className="secondaire">Recalculer les créneaux libres</button>
      </form>
      <FormulaireAction action={creerRdvAction} bouton="Envoyer la proposition" className="carte formulaire pleine-largeur">
        <input type="hidden" name="duree" value={duree} />
        <div className="trois-colonnes">
          <label>Objet<input name="titre" required maxLength={120} placeholder="Point mensuel, entretien RH…" /></label>
          <label>Type<select name="type" defaultValue="rh">{Object.entries(TYPES_RDV).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Modalité<select name="modalite" defaultValue="sur_place">{Object.entries(MODALITES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Lieu (sur place)<input name="lieu" maxLength={200} placeholder="Salle de réunion 2" /></label>
          <label>Lien de visio (facultatif)<input name="lienVisio" type="url" placeholder="Vide = lien Jitsi automatique ; ou lien Teams/Zoom" /></label>
        </div>
        <fieldset className="choix-organisation">
          <legend>Organisation</legend>
          {ORGANISATIONS.map((o) => (
            <label key={o.valeur} className="carte-option">
              <input type="radio" name="mode" value={o.valeur} defaultChecked={o.valeur === "individuel"} />
              <span className="carte-option-titre">{o.titre}</span>
              <span className="carte-option-detail">{o.detail}</span>
            </label>
          ))}
        </fieldset>
        <ParticipantsEtCreneaux personnes={personnes} creneaux={sug} />
        <label>Message (facultatif)<textarea name="message" rows={3} maxLength={1000} placeholder="Ordre du jour, documents à préparer…" /></label>
        <div className="deux-colonnes">
          <label>Pièces jointes (facultatif, 5 au plus, 5 Mo chacune : PDF, images, Word)<input type="file" name="fichiers" multiple accept=".pdf,.png,.jpg,.jpeg,.docx,application/pdf,image/png,image/jpeg" /></label>
          <LiensRdv />
        </div>
      </FormulaireAction>
    </main>
  );
}
