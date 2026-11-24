import type { NextConfig } from "next";

const config: NextConfig = {
  // La base locale de développement (PGlite) ne doit pas être empaquetée par Next.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  poweredByHeader: false,
  async headers() {
    const h = [
      { key: "X-Content-Type-Options", value: "nosniff" },
            { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
    ];
    if (process.env.NODE_ENV === "production") h.push({ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" });
    return [
      // Partout : affichage dans un cadre interdit (anti-clickjacking)…
      { source: "/((?!api/signature/).*)", headers: [...h, { key: "X-Frame-Options", value: "DENY" }] },
      // … sauf le PDF du contrat à signer, affiché dans la page de signature du même site (lot 69)
      { source: "/api/signature/:path*", headers: [...h, { key: "X-Frame-Options", value: "SAMEORIGIN" }] },
    ];
  },
  experimental: { serverActions: { bodySizeLimit: "26mb" } },
};

export default config;
