import Link from "next/link";
import { exigerRole } from "@/lib/session";
import { getDb } from "@/db";
import { PORTEES, dernieresExecutions, getGuichetUrl, listerCles } from "@/lib/api-robot";
import { FormulaireAction } from "@/components/formulaire-action";
import { creerCleAction, revoquerCleAction } from "../../cycles-actions";

export const dynamic = "force-dynamic";
const STATUT: Record<string, [string, string]> = { applique: ["Appliqué", "vert"], simulation: ["Contrôle (simulation)", "bleu"], refuse: ["Refusé", "rouge"], deja_traite: ["Déjà traité", "gris"] };
const quand = (d: Date | null) => (d ? new Date(d).toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }) : "jamais");

export default async function Robot() {
  await exigerRole("RH_ADMIN");
  const db = await getDb();
  const cles = await listerCles(db), execs = await dernieresExecutions(db, 60);
  const guichet = await getGuichetUrl(db);
  const nb = (s: string) => execs.filter((e) => e.statut === s).length;
  return (
    <main>
      <p><Link href="/cycles">← Cycles horaires</Link></p>
      <h1>Robot et accès des applications</h1>
      <p className="sous-titre">Le Guichet RH (outil de tickets) et son robot sont indépendants du SIRH. Ils n'accèdent jamais à la base de données : ils passent par des points d'entrée dédiés, protégés par une clé aux droits limités. Chaque appel du robot est tracé ci-dessous et dans le journal d'activité.{guichet && <> <a href={guichet} target="_blank" rel="noopener noreferrer">Ouvrir le Guichet RH</a></>}</p>
      <div className="cartes-kpi">
        <div className="carte"><p className="sous-titre">Changements appliqués</p><p><strong>{nb("applique")}</strong></p></div>
        <div className="carte"><p className="sous-titre">Contrôles préalables</p><p><strong>{nb("simulation")}</strong></p></div>
        <div className="carte"><p className="sous-titre">Demandes refusées</p><p><strong>{nb("refuse")}</strong></p></div>
        <div className="carte"><p className="sous-titre">Doublons évités</p><p><strong>{nb("deja_traite")}</strong></p></div>
      </div>
      <h2>Journal du robot (60 derniers appels)</h2>
      {execs.length === 0 ? <p className="sous-titre">Le robot n'a encore rien traité.</p> : (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Journal du robot (défilement horizontal possible)">
          <table>
            <thead><tr><th>Date</th><th>Ticket</th><th>Résultat</th><th>Cycle</th><th>Date d'effet</th><th>Personnes</th><th>Motif du refus</th><th>Clé</th></tr></thead>
            <tbody>
              {execs.map((e) => { const d = (e.detail ?? {}) as { codeCycle?: string; dateEffet?: string; collaborateurs?: number; erreurs?: string[] }; const [lib, coul] = STATUT[e.statut] ?? [e.statut, "gris"]; return (
                <tr key={e.id}><td>{quand(e.creeLe)}</td><td>{e.reference ?? "—"}</td><td><span className={`badge ${coul}`}>{lib}</span></td><td>{d.codeCycle ?? "—"}</td><td>{d.dateEffet ?? "—"}</td><td>{d.collaborateurs ?? "—"}</td><td>{(d.erreurs ?? []).slice(0, 3).join(" · ") || "—"}</td><td>{e.cle}</td></tr>
              ); })}
            </tbody>
          </table>
        </div>
      )}
      <h2>Clés d'accès</h2>
      <p className="sous-titre">Une clé n'est affichée qu'une seule fois, à sa création ; le SIRH n'en conserve que l'empreinte. Une clé révoquée cesse de fonctionner immédiatement.</p>
      {cles.length > 0 && (
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Clés d'accès (défilement horizontal possible)">
          <table>
            <thead><tr><th>Nom</th><th>Début de la clé</th><th>Droits</th><th>Créée le</th><th>Dernier usage</th><th>État</th><th></th></tr></thead>
            <tbody>
              {cles.map((c) => (
                <tr key={c.id}><td>{c.nom}</td><td>{c.prefixe}…</td><td>{c.portees.map((p) => PORTEES[p]).join(" · ")}</td><td>{quand(c.creeLe)}</td><td>{quand(c.dernierUsageLe)}</td>
                  <td><span className={`badge ${c.actif ? "vert" : "gris"}`}>{c.actif ? "Active" : "Révoquée"}</span></td>
                  <td>{c.actif && <FormulaireAction action={revoquerCleAction} bouton="Révoquer" secondaire className="formulaire-ligne"><input type="hidden" name="idCle" value={c.id} /></FormulaireAction>}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <FormulaireAction action={creerCleAction} bouton="Créer la clé" className="carte formulaire cle-affichee">
        <h3>Nouvelle clé</h3>
        <label>Nom (qui l'utilise ?)<input name="nom" maxLength={60} required /></label>
        {(Object.keys(PORTEES) as (keyof typeof PORTEES)[]).map((p) => <label key={p} className="case"><input type="checkbox" name="portees" value={p} /> {PORTEES[p]}</label>)}
      </FormulaireAction>
    </main>
  );
}
