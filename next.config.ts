import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // enables forbidden() / unauthorized() for permission checks
    authInterrupts: true,
    serverActions: {
      bodySizeLimit: "10mb", // product photos and design uploads
    },
  },
  // QR landing pages: codes must not leak into search engines or other sites (docs/QR-LOGIN.md § 3)
  async headers() {
    return [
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
