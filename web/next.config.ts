import type { NextConfig } from "next";

const apiUrl = (process.env.NEXT_PUBLIC_API_URL || "https://api.bebedepot.tn").replace(/\/$/, "");

function isLocalApi(url: string) {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1";
  } catch {
    return false;
  }
}

/** API origin + its websocket origin, for the Content-Security-Policy (e.g. http://api.localhost ws://api.localhost). */
function apiOrigins(): string[] {
  try {
    const u = new URL(apiUrl);
    return [u.origin, `${u.protocol === "https:" ? "wss" : "ws"}://${u.host}`];
  } catch {
    return [];
  }
}

function remotePatterns() {
  const cloudinary = [
    { protocol: "https" as const, hostname: "res.cloudinary.com", pathname: "/**" },
  ];
  try {
    const host = new URL(apiUrl).hostname;
    return [
      ...cloudinary,
      { protocol: "http" as const, hostname: host, pathname: "/uploads/**" },
      { protocol: "https" as const, hostname: host, pathname: "/uploads/**" },
    ];
  } catch {
    return [
      ...cloudinary,
      { protocol: "http" as const, hostname: "localhost", pathname: "/uploads/**" },
    ];
  }
}

const nextConfig: NextConfig = {
  images: {
    remotePatterns: remotePatterns(),
    formats: ["image/avif", "image/webp"],
  },
  async redirects() {
    return [
      { source: "/categories", destination: "/produits", permanent: false },
      { source: "/categories/:id", destination: "/produits?categoryId=:id", permanent: false },
    ];
  },
  async rewrites() {
    // Local dev: proxy browser calls to remote Nest API (avoids CORS from localhost:3001)
    if (process.env.NODE_ENV === "development" && !isLocalApi(apiUrl)) {
      return [
        {
          source: "/api-proxy/:path*",
          destination: `${apiUrl}/:path*`,
        },
      ];
    }
    return [];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' https://accounts.google.com https://apis.google.com",
              "style-src 'self' 'unsafe-inline'",
              `img-src 'self' data: blob: https://res.cloudinary.com http://localhost:3000 https: ${apiOrigins().join(" ")}`.trim(),
              "font-src 'self' data:",
              // The configured API (and its websocket) is always allowed — also when it is plain http,
              // e.g. http://api.localhost on the local Kubernetes deployment.
              `connect-src 'self' http://localhost:3000 https: ${apiOrigins().join(" ")}`.trim(),
              "frame-src 'self' https://accounts.google.com https://*.google.com https://maps.googleapis.com https://www.youtube.com https://www.youtube-nocookie.com",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'none'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
