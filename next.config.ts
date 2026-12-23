import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
};

export default nextConfig;

// Makes the local D1 database, R2 bucket and .dev.vars available in `next dev`.
initOpenNextCloudflareForDev();
