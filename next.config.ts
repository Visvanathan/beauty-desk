import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the browser tests build into their own folder, so their test-database pages never mix with .next
  ...(process.env.NEXT_DIST_DIR && { distDir: process.env.NEXT_DIST_DIR }),
  experimental: {
    // enables forbidden() / unauthorized() for permission checks
    authInterrupts: true,
    serverActions: {
      bodySizeLimit: "10mb", // product photos and design uploads
    },
  },
  async redirects() {
    // the bookings section used to live at /admin/parlour; keep old bookmarks working
    return [{ source: "/admin/parlour/:path*", destination: "/admin/bookings/:path*", permanent: true }];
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
