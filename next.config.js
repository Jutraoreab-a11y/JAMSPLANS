// En-têtes de sécurité : pas d'intégration dans un autre site, HTTPS imposé, type des fichiers respecté, adresse d'origine non transmise en entier.
const ENTETES = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), payment=()" },
];
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: ENTETES }],
  // JAMAL PERMIS et Langue sont des pages statiques (public/*.html) servies sur /permis et /langue.
  async rewrites() {
    return [
      { source: "/permis", destination: "/permis.html" },
      { source: "/langue", destination: "/langue.html" },
    ];
  },
};

module.exports = nextConfig;
