import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const LEGACY_PLAYER_HOSTS = [
  "vidfast.vc",
  "player.vidfast.vc",
  "www.vidking.net",
  "watch.streamflix.one",
  "vidsrc.to",
  "vidlink.pro",
  "player.smashy.stream",
  "vidcore.org",
  "play.xpass.top",
  "vidrock.net",
  "vidnest.fun",
  "primesrc.me"
];

const FIXED_IMAGE_HOSTS = [
  "image.tmdb.org",
  "images.metahub.space",
  "live.metahub.space",
  "s4.anilist.co",
  "www.themoviedb.org",
  "upload.wikimedia.org",
  "commons.wikimedia.org"
];

const FIXED_API_HOSTS = [
  "api.themoviedb.org",
  "v3-cinemeta.strem.io",
  "graphql.anilist.co",
  "apis.justwatch.com",
  "raw.githubusercontent.com",
  "commons.wikimedia.org"
];

function validHostname(value: string): boolean {
  return value.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/i.test(value);
}

function configuredMediaHosts(): string[] {
  const hosts = new Set<string>();

  for (const raw of (process.env.ALFAMVIES_PARTNER_ALLOWED_HOSTS || "").split(",")) {
    const host = raw.trim().toLowerCase();
    if (validHostname(host)) hosts.add(host);
  }

  const rawAddons = process.env.ALFAMVIES_STREMIO_ADDONS_JSON || "";
  if (rawAddons.length <= 24_000) {
    try {
      const addons: unknown = JSON.parse(rawAddons);
      if (Array.isArray(addons)) {
        for (const addon of addons.slice(0, 4)) {
          if (!addon || typeof addon !== "object") continue;
          const allowedHosts = (addon as { allowedHosts?: unknown }).allowedHosts;
          if (!Array.isArray(allowedHosts)) continue;
          for (const rawHost of allowedHosts) {
            if (typeof rawHost !== "string") continue;
            const host = rawHost.trim().toLowerCase();
            if (validHostname(host)) hosts.add(host);
          }
        }
      }
    } catch {
      // Invalid optional provider configuration must not broaden the policy.
    }
  }

  return [...hosts].map((host) => "https://" + host);
}

function contentSecurityPolicy(nonce: string): string {
  const configuredHosts = configuredMediaHosts();
  const images = [...FIXED_IMAGE_HOSTS.map((host) => "https://" + host), ...configuredHosts];
  const connections = [...FIXED_API_HOSTS.map((host) => "https://" + host), ...configuredHosts];
  const media = configuredHosts;

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'`,
    `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob: " + [...new Set(images)].join(" "),
    "font-src 'self' data:",
    "connect-src 'self' " + [...new Set(connections)].join(" "),
    "frame-src 'self' " + LEGACY_PLAYER_HOSTS.map((host) => "https://" + host).join(" "),
    "media-src 'self' blob: data: " + media.join(" "),
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests"
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const nonce = randomBytes(16).toString("base64");
  const policy = contentSecurityPolicy(nonce);
  const requestHeaders = new Headers(request.headers);

  // Next.js reads this request CSP and applies the nonce to framework/script/style tags.
  requestHeaders.set("Content-Security-Policy", policy);
  requestHeaders.set("x-nonce", nonce);

  const response = NextResponse.next({
    request: { headers: requestHeaders }
  });
  response.headers.set("Content-Security-Policy", policy);

  // The nonce belongs to this HTML response only. Never let a shared cache reuse it.
  if (request.nextUrl.pathname === "/" || request.nextUrl.pathname === "/credits") {
    response.headers.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
  }

  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico).*)"
    }
  ]
};
