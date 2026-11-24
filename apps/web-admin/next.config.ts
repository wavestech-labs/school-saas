import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@school-saas/contracts", "@school-saas/online-guard"],
};

export default nextConfig;
