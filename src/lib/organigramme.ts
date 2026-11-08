/** Construit l'arbre hiérarchique id_manager → id_collaborateur, sans jamais planter sur des données imparfaites (manager inconnu, boucle). */
export type Noeud = { id: number; prenom: string; nom: string; poste: string; service: string; idManager: number | null };
export type Arbre = Noeud & { enfants: Arbre[]; managerExterne?: { prenom: string; nom: string; service: string } };

export type Resultat = { racines: Arbre[]; anomalies: string[]; total: number };

/**
 * @param service si renseigné, ne garde que les personnes de ce service. Les personnes dont le manager est dans un autre service
 *                deviennent des racines de leur département, avec la mention de leur manager externe.
 */
export function construireArbre(personnes: Noeud[], service?: string): Resultat {
  const tous = new Map(personnes.map((p) => [p.id, p]));
  const gardes = personnes.filter((p) => !service || p.service === service);
  const ids = new Set(gardes.map((p) => p.id));
  const anomalies: string[] = [];
  const enfantsDe = new Map<number, Noeud[]>();
  const racines: Noeud[] = [];

  // Détection des boucles (A manage B qui manage A) : on coupe le lien pour ne garder qu'une racine.
  const enBoucle = new Set<number>();
  for (const p of gardes) {
    const vus = new Set<number>([p.id]);
    let cur = p.idManager !== null ? tous.get(p.idManager) : undefined;
    while (cur) {
      if (vus.has(cur.id)) { if (cur.id === p.id) enBoucle.add(p.id); break; }
      vus.add(cur.id);
      cur = cur.idManager !== null ? tous.get(cur.idManager) : undefined;
    }
  }
  for (const p of gardes) {
    if (p.idManager === p.id) { anomalies.push(`${p.prenom} ${p.nom} est son propre manager.`); racines.push(p); continue; }
    if (p.idManager !== null && !tous.has(p.idManager)) anomalies.push(`${p.prenom} ${p.nom} : manager n° ${p.idManager} introuvable.`);
    if (enBoucle.has(p.id)) anomalies.push(`${p.prenom} ${p.nom} : boucle dans la hiérarchie.`);
    if (p.idManager !== null && ids.has(p.idManager) && !enBoucle.has(p.id)) {
      enfantsDe.set(p.idManager, [...(enfantsDe.get(p.idManager) ?? []), p]);
    } else racines.push(p);
  }
  // Une boucle pure n'a aucune racine : on en désigne une (la plus petite id) pour ne perdre personne.
  const atteints = new Set<number>();
  const marquer = (id: number) => { if (atteints.has(id)) return; atteints.add(id); (enfantsDe.get(id) ?? []).forEach((e) => marquer(e.id)); };
  racines.forEach((r) => marquer(r.id));
  for (const p of [...gardes].sort((a, b) => a.id - b.id)) if (!atteints.has(p.id)) { racines.push(p); marquer(p.id); }

  const tri = (a: Noeud, b: Noeud) => a.nom.localeCompare(b.nom) || a.prenom.localeCompare(b.prenom);
  const bati = new Set<number>();
  const noeud = (p: Noeud): Arbre => {
    bati.add(p.id);
    const ext = service && p.idManager !== null && tous.has(p.idManager) && !ids.has(p.idManager) ? tous.get(p.idManager)! : undefined;
    return { ...p, enfants: (enfantsDe.get(p.id) ?? []).filter((e) => !bati.has(e.id)).sort(tri).map(noeud),
      ...(ext ? { managerExterne: { prenom: ext.prenom, nom: ext.nom, service: ext.service } } : {}) };
  };
  const arbres = [...racines].sort((a, b) => taille(enfantsDe, b.id) - taille(enfantsDe, a.id) || tri(a, b)).map(noeud);
  return { racines: arbres, anomalies, total: gardes.length };
}

function taille(e: Map<number, Noeud[]>, id: number, vus = new Set<number>()): number {
  if (vus.has(id)) return 0; vus.add(id);
  return (e.get(id) ?? []).reduce((s, x) => s + 1 + taille(e, x.id, vus), 0);
}
