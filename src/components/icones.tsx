/** Icônes en SVG (style contour). Aucune dépendance externe. */
const CHEMINS: Record<string, string> = {
  accueil: "M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10",
  personnes: "M16 19v-1.2a3.8 3.8 0 0 0-3.8-3.8H7.8A3.8 3.8 0 0 0 4 17.8V19M10 11a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM20 19v-1.1a3.3 3.3 0 0 0-2.4-3.2M15.5 4.8a3.2 3.2 0 0 1 0 6.1",
  dossier: "M5 4h9l5 5v11H5V4ZM14 4v5h5M8.5 13h7M8.5 16.5h7",
  absences: "M4 6.5h16V20H4V6.5ZM4 10.5h16M8 4v5M16 4v5",
  calendrier: "M4 6.5h16V20H4V6.5ZM4 10.5h16M8 4v5M16 4v5M8 14h2M12 14h2M16 14h.01M8 17h2M12 17h2",
  organigramme: "M9 4h6v4H9V4ZM3.5 16h6v4h-6v-4ZM14.5 16h6v4h-6v-4ZM12 8v4M6.5 16v-4h11v4",
  equipe: "M12 12.2a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8ZM5.5 20v-1a6.5 6.5 0 0 1 13 0v1",
  alertes: "M12 4a5.5 5.5 0 0 0-5.5 5.5c0 5-2 6-2 6h15s-2-1-2-6A5.5 5.5 0 0 0 12 4ZM10.2 19a2 2 0 0 0 3.6 0",
  effectifs: "M5 20V10M10 20V4M15 20v-7M20 20V8",
  visites: "M12 20.5S4 15.8 4 9.9A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 8 2.5c0 5.9-8 10.6-8 10.6ZM9 11h6M12 8v6",
  paie: "M3.5 7h17v11h-17V7ZM3.5 11h17M7 15h3",
  import: "M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14",
  comptes: "M12 3 4.5 6v5.5c0 4.4 3 7.6 7.5 9.5 4.5-1.9 7.5-5.1 7.5-9.5V6L12 3ZM9.5 12l2 2 3.5-4",
  reglages: "M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM19.2 13.5l1.6 1.2-1.7 3-1.9-.7a7 7 0 0 1-1.6.9l-.3 2h-3.4l-.3-2a7 7 0 0 1-1.6-.9l-1.9.7-1.7-3 1.6-1.2a7 7 0 0 1 0-1.8L4.4 10.5l1.7-3 1.9.7a7 7 0 0 1 1.6-.9l.3-2h3.4l.3 2a7 7 0 0 1 1.6.9l1.9-.7 1.7 3-1.6 1.2c.1.6.1 1.2 0 1.8Z",
  formation: "M3 9.5 12 5l9 4.5-9 4.5-9-4.5ZM7 12v4.5c0 1 2.2 2.5 5 2.5s5-1.5 5-2.5V12M21 9.5V15",
  recrutement: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20M10.5 7.5v6M7.5 10.5h6",
  entretiens: "M4 5.5h16v10H12l-4.5 3.5v-3.5H4v-10ZM8 9.5h8M8 12.5h5",
  recherche: "M10.8 17.6a6.8 6.8 0 1 0 0-13.6 6.8 6.8 0 0 0 0 13.6ZM16 16l4.5 4.5",
  menu: "M4 7h16M4 12h16M4 17h16",
  lune: "M20 14.5A8 8 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z",
  soleil: "M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM12 2.5v2M12 19.5v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2.5 12h2M19.5 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  velo: "M6 18a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM18 18a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 15l3.5-6h5.5L18 15M9.5 9 8 6H6M15 9l-1.5-3H16",
  cloche: "M12 4a5.5 5.5 0 0 0-5.5 5.5c0 5-2 6-2 6h15s-2-1-2-6A5.5 5.5 0 0 0 12 4ZM10.2 19a2 2 0 0 0 3.6 0",
  sortie: "M9 4.5H5.5v15H9M14 8l4 4-4 4M18 12H9.5",
  horloge: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM12 7.5V12l3 2",
  etoile: "M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8L12 3.8Z",
  coeur: "M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z",
  loupe: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM20 20l-4.8-4.8",
  chevron: "M9 6l6 6-6 6",
  bulle: "M4.5 5.5h15v10h-8l-4 3.5v-3.5h-3ZM8.5 10.5h7",
};

export function Icone({ nom, taille = 18 }: { nom: string; taille?: number }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={CHEMINS[nom] ?? CHEMINS.accueil} />
    </svg>
  );
}
