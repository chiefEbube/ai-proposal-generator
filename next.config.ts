import type { NextConfig } from "next";
import { parseEnv } from "./lib/env-schema";

// Static pages can be served without starting the server, so on Vercel check
// the environment during the build too. Local builds do not need the variables.
if (process.env.VERCEL) parseEnv(process.env);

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
};

export default nextConfig;
