/** Graphiques en SVG pur, rendus côté serveur. Chaque graphique est accompagné de son tableau de valeurs pour l'accessibilité. */
const eur = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 0 });
const MOIS_COURT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

export function Histogramme({ titre, donnees }: { titre: string; donnees: { annee: number; mois: number; brut: number; cout: number }[] }) {
  const W = 640, H = 240, G = 50, B = 34, T = 14;
  const max = Math.max(1, ...donnees.map((d) => d.cout));
  const pas = (W - G - 8) / donnees.length, lb = Math.min(pas * 0.34, 18);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  return (
    <figure className="graphique">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={titre} width="100%">
        {[0, 0.5, 1].map((f) => (
          <g key={f}><line x1={G} x2={W - 8} y1={y(max * f)} y2={y(max * f)} stroke="var(--bord)" strokeWidth="1" />
            <text x={G - 6} y={y(max * f) + 4} textAnchor="end" fontSize="10" fill="var(--discret)">{eur(max * f)}</text></g>
        ))}
        {donnees.map((d, i) => {
          const x = G + i * pas + pas / 2;
          return (
            <g key={i}>
              <title>{`${MOIS_COURT[d.mois - 1]} ${d.annee} : brut ${eur(d.brut)} €, coût employeur ${eur(d.cout)} €`}</title>
              {d.brut > 0 && <rect x={x - lb - 1} y={y(d.brut)} width={lb} height={H - B - y(d.brut)} fill="var(--accent)" rx="2" />}
              {d.cout > 0 && <rect x={x + 1} y={y(d.cout)} width={lb} height={H - B - y(d.cout)} fill="#7c8cff" rx="2" />}
              <text x={x} y={H - B + 14} textAnchor="middle" fontSize="9.5" fill="var(--discret)">{MOIS_COURT[d.mois - 1]}</text>
              {d.mois === 1 || i === 0 ? <text x={x} y={H - B + 26} textAnchor="middle" fontSize="9" fill="var(--discret)">{d.annee}</text> : null}
            </g>
          );
        })}
      </svg>
      <figcaption className="legende"><span><i style={{ background: "var(--accent)" }} /> Masse salariale brute</span><span><i style={{ background: "#7c8cff" }} /> Coût employeur</span><span>Montants en €</span></figcaption>
    </figure>
  );
}

export function CourbeNet({ titre, points }: { titre: string; points: { libelle: string; net: number }[] }) {
  if (points.length < 2) return <p className="sous-titre">La courbe apparaît à partir de deux bulletins.</p>;
  const W = 640, H = 200, G = 54, B = 30, T = 14;
  const min = Math.min(...points.map((p) => p.net)), max = Math.max(...points.map((p) => p.net));
  const bas = Math.max(0, min - (max - min || max) * 0.25), haut = max + (max - min || max) * 0.15;
  const x = (i: number) => G + (i * (W - G - 16)) / (points.length - 1);
  const y = (v: number) => T + (H - T - B) * (1 - (v - bas) / (haut - bas || 1));
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.net).toFixed(1)}`).join(" ");
  return (
    <figure className="graphique">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={titre} width="100%">
        {[bas, (bas + haut) / 2, haut].map((v) => (
          <g key={v}><line x1={G} x2={W - 8} y1={y(v)} y2={y(v)} stroke="var(--bord)" /><text x={G - 6} y={y(v) + 4} textAnchor="end" fontSize="10" fill="var(--discret)">{eur(v)}</text></g>
        ))}
        <path d={d} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" />
        {points.map((p, i) => (
          <g key={i}><circle cx={x(i)} cy={y(p.net)} r="3.5" fill="var(--accent)"><title>{`${p.libelle} : ${p.net.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} € net`}</title></circle>
            <text x={x(i)} y={H - B + 14} textAnchor="middle" fontSize="9.5" fill="var(--discret)">{p.libelle}</text></g>
        ))}
      </svg>
      <figcaption className="legende"><span>Net à payer, en €</span></figcaption>
    </figure>
  );
}

const PALETTE = ["#3aa0ff", "#7c8cff", "#ffb454", "#4ade9c", "#ff7a90", "#b8c4d6"];

/** Camembert (anneau). Les valeurs sont aussi écrites dans la légende : la couleur ne porte jamais seule l'information. */
export function Anneau({ titre, donnees }: { titre: string; donnees: { cle: string; n: number }[] }) {
  const total = donnees.reduce((s, d) => s + d.n, 0) || 1;
  const R = 70, r = 42, C = 90;
  let angle = -Math.PI / 2;
  const arcs = donnees.map((d, i) => {
    const a = (d.n / total) * Math.PI * 2, a0 = angle, a1 = angle + a; angle = a1;
    const pt = (rad: number, ang: number) => `${(C + rad * Math.cos(ang)).toFixed(2)},${(C + rad * Math.sin(ang)).toFixed(2)}`;
    const grand = a > Math.PI ? 1 : 0;
    const chemin = d.n === total ? `M${C},${C - R} A${R},${R} 0 1 1 ${C - 0.01},${C - R} L${C - 0.01},${C - r} A${r},${r} 0 1 0 ${C},${C - r} Z`
      : `M${pt(R, a0)} A${R},${R} 0 ${grand} 1 ${pt(R, a1)} L${pt(r, a1)} A${r},${r} 0 ${grand} 0 ${pt(r, a0)} Z`;
    return <path key={d.cle} d={chemin} fill={PALETTE[i % PALETTE.length]}><title>{`${d.cle} : ${d.n}`}</title></path>;
  });
  return (
    <figure className="graphique anneau">
      <svg viewBox="0 0 180 180" role="img" aria-label={titre} width="180" height="180">{arcs}<text x={C} y={C + 6} textAnchor="middle" fontSize="20" fontWeight="700" fill="var(--texte)">{total === 1 && donnees.length === 0 ? 0 : donnees.reduce((s, d) => s + d.n, 0)}</text></svg>
      <figcaption className="legende colonne">
        {donnees.map((d, i) => <span key={d.cle}><i style={{ background: PALETTE[i % PALETTE.length] }} /> {d.cle} : {d.n} ({Math.round((d.n / total) * 100)} %)</span>)}
      </figcaption>
    </figure>
  );
}

/** Histogramme vertical simple (pyramide des âges). */
export function HistogrammeSimple({ titre, donnees, unite = "" }: { titre: string; donnees: { cle: string; n: number }[]; unite?: string }) {
  const W = 560, H = 210, G = 30, B = 30, T = 16;
  const max = Math.max(1, ...donnees.map((d) => d.n));
  const pas = (W - G - 8) / Math.max(donnees.length, 1), l = Math.min(pas * 0.62, 44);
  return (
    <figure className="graphique">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={titre} width="100%">
        <line x1={G} x2={W - 8} y1={H - B} y2={H - B} stroke="var(--bord)" />
        {donnees.map((d, i) => {
          const x = G + i * pas + pas / 2, h = ((H - B - T) * d.n) / max;
          return (<g key={d.cle}><title>{`${d.cle} : ${d.n}${unite}`}</title>
            <rect x={x - l / 2} y={H - B - h} width={l} height={h} fill="var(--accent)" rx="2" />
            <text x={x} y={H - B - h - 4} textAnchor="middle" fontSize="10" fill="var(--texte)">{d.n}</text>
            <text x={x} y={H - B + 14} textAnchor="middle" fontSize="9.5" fill="var(--discret)">{d.cle}</text></g>);
        })}
      </svg>
    </figure>
  );
}

/** Barres horizontales avec valeurs écrites. */
export function BarresHorizontales({ titre, donnees }: { titre: string; donnees: { cle: string; n: number }[] }) {
  const max = Math.max(1, ...donnees.map((d) => d.n));
  return (
    <ul className="barres" aria-label={titre}>
      {donnees.map((d) => (<li key={d.cle}><span className="barre-lib">{d.cle}</span><span className="barre-piste"><span className="barre-val" style={{ width: `${(d.n / max) * 100}%` }} /></span><span className="barre-n">{d.n}</span></li>))}
    </ul>
  );
}
