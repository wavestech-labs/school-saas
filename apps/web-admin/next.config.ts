import type { NextConfig } from "next";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { PrismaPlugin } from "@prisma/nextjs-monorepo-workaround-plugin";

const require = createRequire(import.meta.url);

function findPrismaCompilerWasm(): string | undefined {
  const candidates: string[] = [];
  try {
    const dbEntry = require.resolve("@school-saas/db");
    const prismaClientEntry = require.resolve("@prisma/client", {
      paths: [path.dirname(dbEntry)],
    });
    candidates.push(
      path.resolve(path.dirname(prismaClientEntry), "../../.prisma/client/query_compiler_bg.wasm"),
    );
  } catch {
    // Fall through to direct and workspace-relative lookups
  }
  try {
    const prismaClientEntry = require.resolve("@prisma/client");
    candidates.push(
      path.resolve(path.dirname(prismaClientEntry), "../../.prisma/client/query_compiler_bg.wasm"),
    );
  } catch {
    // Fall through to workspace-relative lookup
  }
  candidates.push(
    path.resolve(process.cwd(), "node_modules/.prisma/client/query_compiler_bg.wasm"),
  );
  return candidates.find((candidate) => fs.existsSync(candidate));
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    "@school-saas/api",
    "@school-saas/contracts",
    "@school-saas/db",
    "@school-saas/online-guard",
  ],
  serverExternalPackages: ["@prisma/client"],
  outputFileTracingIncludes: {
    "/api/[...path]": ["./.next/server/chunks/query_compiler_bg.wasm"],
  },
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
      : Array.from(new Set(["'self'", "http://127.0.0.1:4000", "http://localhost:4000", localApiOrigin])).join(" ");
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
  webpack: (config, { isServer, nextRuntime, webpack }) => {
    if (isServer) {
      config.plugins.push(new PrismaPlugin());
      if (nextRuntime !== "edge") {
        config.plugins.push({
          apply(compiler: {
            outputPath: string;
            hooks: {
              compilation: {
                tap: (
                  name: string,
                  cb: (compilation: {
                    hooks: {
                      processAssets: {
                        tap: (
                          opts: { name: string; stage: number },
                          cb: (assets: Record<string, unknown>) => void,
                        ) => void;
                      };
                    };
                    getAsset: (name: string) => { source: { source: () => string | Buffer } };
                    updateAsset: (name: string, source: unknown) => void;
                  }) => void,
                ) => void;
              };
              done: { tap: (name: string, cb: () => void) => void };
            };
          }) {
            const wasmDestinations = new Set<string>();

            compiler.hooks.compilation.tap("CopyPrismaCompilerWasm", (compilation) => {
              compilation.hooks.processAssets.tap(
                {
                  name: "CopyPrismaCompilerWasm",
                  stage: webpack.Compilation.PROCESS_ASSETS_STAGE_ANALYSE,
                },
                (assets) => {
                  for (const assetName of Object.keys(assets)) {
                    if (!assetName.endsWith(".js")) continue;
                    const contents = String(compilation.getAsset(assetName).source.source());
                    if (!contents.includes("query_compiler_bg.wasm")) continue;
                    const assetDir = path.dirname(path.resolve(compiler.outputPath, assetName));
                    wasmDestinations.add(path.join(assetDir, "query_compiler_bg.wasm"));
                  }
                },
              );

              compilation.hooks.processAssets.tap(
                {
                  name: "CopyPrismaCompilerWasmNft",
                  stage: webpack.Compilation.PROCESS_ASSETS_STAGE_REPORT,
                },
                (assets) => {
                  if (wasmDestinations.size === 0) return;
                  for (const assetName of Object.keys(assets)) {
                    if (!assetName.endsWith(".nft.json")) continue;
                    const assetDir = path.dirname(path.resolve(compiler.outputPath, assetName));
                    const nft = JSON.parse(String(compilation.getAsset(assetName).source.source()));
                    let changed = false;
                    for (const dest of wasmDestinations) {
                      const rel = path.relative(assetDir, dest);
                      if (!nft.files.includes(rel)) {
                        nft.files.push(rel);
                        changed = true;
                      }
                    }
                    if (changed) {
                      compilation.updateAsset(
                        assetName,
                        new webpack.sources.RawSource(JSON.stringify(nft)),
                      );
                    }
                  }
                },
              );
            });

            compiler.hooks.done.tap("CopyPrismaCompilerWasm", () => {
              if (wasmDestinations.size === 0) return;
              const wasmSrc = findPrismaCompilerWasm();
              if (!wasmSrc) {
                throw new Error(
                  "CopyPrismaCompilerWasm: could not locate Prisma query_compiler_bg.wasm. Run `prisma generate` in packages/db.",
                );
              }
              for (const dest of wasmDestinations) {
                fs.mkdirSync(path.dirname(dest), { recursive: true });
                fs.copyFileSync(wasmSrc, dest);
              }
            });
          },
        });
      }
    }
    return config;
  },
};

export default nextConfig;
