import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // enables forbidden() / unauthorized() for permission checks
    authInterrupts: true,
    serverActions: {
      bodySizeLimit: "10mb", // product photos and design uploads
    },
  },
  async headers() {
    return [
      // Baseline headers for every route. The payment pages and the admin panel deserve these even
      // when the site sits behind a reverse proxy, so they are set here rather than left to nginx.
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          // frame-ancestors is the modern equivalent of X-Frame-Options; base-uri stops <base> tricks
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=(), payment=(self)" },
          // HTTPS-only for two years; harmless on localhost because browsers ignore it there
          ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }] : []),
        ],
      },
      // QR landing pages: codes must not leak into search engines or other sites (docs/QR-LOGIN.md § 3)
      {
        source: "/q/:code*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
