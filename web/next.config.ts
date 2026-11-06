import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Lets your phone open the dev site over the same Wi-Fi or hotspot
  allowedDevOrigins: ["172.20.10.*", "192.168.*.*", "10.*.*.*"],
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
