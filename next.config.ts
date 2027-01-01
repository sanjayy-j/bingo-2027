import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page depends on who is signed in, so nothing is cached between players.
  agentRules: false,
  poweredByHeader: false,
  // Proof photos pass through a form. Vercel allows up to 4.5 MB for a request.
  experimental: { serverActions: { bodySizeLimit: "4.4mb" } },
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
