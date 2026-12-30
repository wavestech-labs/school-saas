import type { NextConfig } from "next";
import { PrismaPlugin } from "@prisma/nextjs-monorepo-workaround-plugin";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    "@school-saas/api",
    "@school-saas/contracts",
    "@school-saas/db",
    "@school-saas/online-guard",
  ],
  serverExternalPackages: ["@prisma/client"],
  async headers() {
    const isProduction = process.env.NODE_ENV === "production";
    let localApiOrigin = "http://127.0.0.1:4000";
    try {
      const configuredApi = new URL(process.env.NEXT_PUBLIC_API_URL || localApiOrigin);
      if (configuredApi.protocol === "http:" && ["localhost", "127.0.0.1"].includes(configuredApi.hostname)) {
        localApiOrigin = configuredApi.origin;
      }
    } catch {
      // Keep the development policy restricted to the loopback default.
    }
    const scriptSources = isProduction
      ? "'self' 'unsafe-inline'"
      : "'self' 'unsafe-inline' 'unsafe-eval'";
    const connectSources = isProduction
      ? "'self'"
      : `'self' ${localApiOrigin}`;
    const contentSecurityPolicy = [
      "default-src 'self'",
      `script-src ${scriptSources}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https:",
      `connect-src ${connectSources}`,
      "media-src 'self' blob: data:",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      ...(isProduction ? ["upgrade-insecure-requests"] : []),
    ].join("; ");

    const headers = [
      { key: "Content-Security-Policy", value: contentSecurityPolicy },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
    ];
    if (isProduction)
      headers.push({
        key: "Strict-Transport-Security",
        value: "max-age=31536000",
      });

    return [{ source: "/:path*", headers }];
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.plugins.push(new PrismaPlugin());
    }
    return config;
  },
};

export default nextConfig;
