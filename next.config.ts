import type { NextConfig } from "next";
import { parseEnv } from "./lib/env-schema";

// Static pages can be served without starting the server, so on Vercel check
// the environment during the build too. Local builds do not need the variables.
if (process.env.VERCEL) parseEnv(process.env);

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Loaded by Node as-is. Bundling it broke the dev server's server actions
  // (the import of fontkit failed while the module was being evaluated).
  serverExternalPackages: ["fontkit"],
  partialPrefetching: true,
  // No other site may frame the app, and browsers must not guess file types.
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    },
  ],
  // The PDF fonts are read from disk at run time, which tracing cannot see.
  outputFileTracingIncludes: { "/proposals/**": ["./lib/pdf/fonts/*"] },
  experimental: {
    // Meeting notes uploads: 4 MB files plus the multipart overhead, and under
    // Vercel's 4.5 MB request limit. The default is 1 MB.
    serverActions: { bodySizeLimit: "4.5mb" },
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
