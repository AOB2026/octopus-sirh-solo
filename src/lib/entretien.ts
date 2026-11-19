/** Retranscription d'entretien (lot 58) : formulaire RH type, pré-remplissage local, mentions obligatoires. Fonctions pures. */

export const SECTIONS = [
  { cle: "points", titre: "Points abordés", mots: [] as string[] },
  { cle: "bilan", titre: "Bilan et réussites de la période", mots: ["réussi", "réussite", "fier", "bien passé", "satisf", "atteint", "bilan", "bravo", "félicit", "progrès"] },
  { cle: "difficultes", titre: "Difficultés rencontrées", mots: ["difficult", "problème", "compliqué", "bloqu", "manque", "retard", "tension", "charge", "stress", "fatigue"] },
  { cle: "objectifs", titre: "Objectifs fixés", mots: ["objectif", "d'ici", "échéance", "cible", "prochain trimestre", "prochaine période", "il faudra", "on vise", "indicateur"] },
  { cle: "formation", titre: "Besoins de formation et d'accompagnement", mots: ["formation", "former", "apprendre", "compétence", "accompagn", "tutorat", "certification", "monter en"] },
  { cle: "evolution", titre: "Souhaits d'évolution", mots: ["évolu", "poste", "promotion", "mobilité", "carrière", "responsabilit", "projet professionnel", "envie de"] },
  { cle: "conclusions", titre: "Conclusions et suites à donner", mots: ["conclu", "on se revoit", "prochaine étape", "action", "suite", "je propose", "on retient", "décid", "valid"] },
  { cle: "commentaires", titre: "Commentaires du collaborateur", mots: [] as string[] },
] as const;
export type CleSection = (typeof SECTIONS)[number]["cle"];
export const formulaireVide = (): Record<string, string> => Object.fromEntries(SECTIONS.map((s) => [s.cle, ""]));

/** Pré-remplissage local (sans IA externe) : chaque phrase est rangée dans la section dont elle contient le plus de mots-clés ; sinon « Points abordés ». */
export function preRemplir(transcription: string): Record<string, string> {
  const f = formulaireVide();
  const phrases = transcription.replace(/\s+/g, " ").split(/(?<=[.!?…])\s+|\n+/).map((x) => x.trim()).filter((x) => x.length > 3);
  const n = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  for (const p of phrases) {
    const np = n(p);
    let meilleure: string = "points", score = 0;
    for (const s of SECTIONS) { const sc = s.mots.filter((m) => np.includes(n(m))).length; if (sc > score) { score = sc; meilleure = s.cle; } }
    f[meilleure] = f[meilleure] ? `${f[meilleure]}\n- ${p}` : `- ${p}`;
  }
  return f;
}

export type Consentement = { nom: string; decision: "accepte" | "refuse"; le: string };
export type Segment = { debut: string; fin?: string; motif?: string };
const h = (iso: string) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris" });

/** Mentions obligatoires du compte-rendu : consentements à l'enregistrement et à la retranscription, captation, usage de l'IA, prises de connaissance. */
export function mentions(o: { consentements: Consentement[]; segments: Segment[]; demandesArret: { nom: string; le: string; levee?: string }[]; redaction: string | null; prises?: { nom: string; le: string }[]; moteur: string }): string[] {
  const out: string[] = [];
  out.push(`Enregistrement sonore et retranscription : validés par ${o.consentements.filter((c) => c.decision === "accepte").map((c) => `${c.nom} (le ${h(c.le)})`).join(", ") || "personne"}.`);
  const refus = o.consentements.filter((c) => c.decision === "refuse");
  if (refus.length) out.push(`Refus d'enregistrement : ${refus.map((c) => `${c.nom} (le ${h(c.le)})`).join(", ")}. Aucune captation n'a eu lieu.`);
  if (o.segments.length) out.push(`Captation sonore : ${o.segments.map((s) => `de ${h(s.debut).slice(-8, -3)} à ${s.fin ? h(s.fin).slice(-8, -3) : "la fin"}${s.motif ? ` (arrêt : ${s.motif})` : ""}`).join(" ; ")}. Transcription réalisée par ${o.moteur}. Aucun fichier audio n'est conservé ; la transcription brute est effacée à la clôture.`);
  for (const d of o.demandesArret) out.push(`Arrêt de la captation demandé par ${d.nom} le ${h(d.le)}${d.levee ? ` (levé le ${h(d.levee)})` : ""} ; l'entretien s'est poursuivi.`);
  out.push(o.redaction === "ia_claude" ? "Rédaction assistée par intelligence artificielle (Claude, Anthropic) à partir de la transcription, puis relue et validée par le manager."
    : o.redaction === "pre_remplissage_local" ? "Pré-remplissage automatique du formulaire à partir de la transcription (traitement local, sans IA externe), puis relu et complété par le manager."
    : "Compte-rendu rédigé par le manager.");
  if (o.prises?.length) out.push(`Prise de connaissance : ${o.prises.map((p) => `${p.nom} le ${h(p.le)}`).join(" ; ")}.`);
  return out;
}

/** Texte d'information présenté avant le consentement (RGPD, art. 13). */
export const INFORMATION_CONSENTEMENT = [
  "Finalité : rédiger le compte-rendu de cet entretien. Base légale : votre consentement, que vous pouvez refuser sans conséquence ; l'entretien a alors lieu sans captation.",
  "La parole est transcrite en texte par la reconnaissance vocale du navigateur de l'organisateur (Chrome transmet le son à Google pour la transcription). Aucun fichier audio n'est enregistré.",
  "La transcription peut être mise en forme par une intelligence artificielle (Claude, Anthropic) si l'entreprise l'a activée ; le compte-rendu le mentionne. Il est relu par le manager.",
  "Chaque participant peut demander l'arrêt de la captation à tout moment : elle s'interrompt et l'entretien continue.",
  "La transcription brute est effacée à la clôture ; seul le compte-rendu validé est conservé dans les dossiers des participants (durée du contrat).",
];
