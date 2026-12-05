import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: {
    useTypeScriptCli: false,
  },
  async headers() {
    return [
      {
        source: "/photo-variants/:file",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
  async redirects() {
    return [
      { source: "/", destination: "/vi", permanent: false },
      { source: "/about", destination: "/vi/about", permanent: true },
      { source: "/projects", destination: "/vi/projects", permanent: true },
      { source: "/blog", destination: "/vi/blog", permanent: true },
      { source: "/photos", destination: "/vi/photos", permanent: true },
    ];
  },
};

export default nextConfig;
