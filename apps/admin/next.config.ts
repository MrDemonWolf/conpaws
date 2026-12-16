import { fileURLToPath } from "node:url";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import type { NextConfig } from "next";
import { adminSecurityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  typedRoutes: true,
  reactCompiler: true,
  // Serve bundled images directly on the Worker.
  images: { unoptimized: true },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: adminSecurityHeaders() }];
  },
  turbopack: {
    root: fileURLToPath(new URL("../..", import.meta.url)),
  },
  allowedDevOrigins: ["localhost", "127.0.0.1"],
};

initOpenNextCloudflareForDev();

export default nextConfig;
