import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    const securityHeaders = [
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
      // ALFAMVIES is a public, same-origin app. Do not grant arbitrary origins API read access.
      { key: "Access-Control-Allow-Origin", value: "https://alfamvies.vercel.app" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" }
    ];
    return [{ source: "/:path*", headers: securityHeaders }];
  }
};

export default nextConfig;
