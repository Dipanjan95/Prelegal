import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const sharedConfig: NextConfig = {
  // The backend finds a page such as /create/ by its index.html, which needs the
  // trailing slash.
  trailingSlash: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

/** While developing, requests for the API go to a backend that runs separately. */
const developmentConfig: NextConfig = {
  ...sharedConfig,
  rewrites: async () => [
    {
      source: "/api/:path*",
      destination: `http://127.0.0.1:${process.env.PRELEGAL_PORT || 8000}/api/:path*`,
    },
  ],
  // The API's addresses have no trailing slash.
  skipTrailingSlashRedirect: true,
  // The AI can take longer to answer than the default of 30 seconds.
  experimental: { proxyTimeout: 100_000 },
};

/** The backend serves the built site as static files. */
const buildConfig: NextConfig = { ...sharedConfig, output: "export" };

export default function config(phase: string): NextConfig {
  return phase === PHASE_DEVELOPMENT_SERVER ? developmentConfig : buildConfig;
}
