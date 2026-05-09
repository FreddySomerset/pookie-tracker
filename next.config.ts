import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // geo-tz reads binary .dat tz boundary files from its own node_modules at
  // runtime via fs. If we let webpack bundle it, those files don't end up in
  // the serverless function output and lookups crash.
  serverExternalPackages: ["geo-tz"],
};

export default nextConfig;
