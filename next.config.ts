import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Stops `next dev` from adding its own text to AGENTS.md, which is our product brief.
  agentRules: false,
  experimental: { agentUpgrade: false },
  cacheComponents: true,
  partialPrefetching: true,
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
