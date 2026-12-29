import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The backend serves the built site. It finds a page such as /nda/ by its
  // index.html, which needs the trailing slash.
  output: "export",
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

export default nextConfig;
