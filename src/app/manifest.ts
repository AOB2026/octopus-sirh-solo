import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Octopus SIRH",
    short_name: "Octopus",
    description: "SIRH : gestion des temps et activités, administration du personnel, paie, pilotage RH",
    lang: "fr",
    start_url: "/accueil",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1f4e8c",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Poser une absence", url: "/absences" },
      { name: "Calendrier", url: "/calendrier" },
    ],
  };
}
