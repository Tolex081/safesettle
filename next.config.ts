import type { NextConfig } from "next";

/**
 * Hosts allowed through the Next.js Image Optimization API.
 * Keep this list explicit: wildcard hosts let anyone use our optimizer as a proxy.
 * Long-tail token logos hosted elsewhere (IPFS, Arweave, random CDNs) should be
 * rendered with `unoptimized` instead of widening this list.
 */
const TOKEN_LOGO_HOSTS = [
  "assets.coingecko.com",
  "coin-images.coingecko.com",
  "assets.geckoterminal.com",
  "static.jup.ag",
] as const;

const nextConfig: NextConfig = {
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
  images: {
    remotePatterns: [
      ...TOKEN_LOGO_HOSTS.map((hostname) => ({
        protocol: "https" as const,
        hostname,
        port: "",
        pathname: "/**",
      })),
      {
        protocol: "https",
        hostname: "raw.githubusercontent.com",
        port: "",
        pathname: "/solana-labs/token-list/**",
      },
    ],
  },
};

export default nextConfig;
