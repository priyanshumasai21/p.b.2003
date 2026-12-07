/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  reactStrictMode: true,
  transpilePackages: ["@pb2003/shared"],
  poweredByHeader: false,
  images: { unoptimized: true },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Created-By", value: "Priyanshu Bhatia - P.B.2003" }],
      },
    ];
  },
};

export default nextConfig;
