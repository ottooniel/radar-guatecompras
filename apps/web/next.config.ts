import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg"],
  transpilePackages: ["@radar-guatecompras/core"],
};

export default nextConfig;
