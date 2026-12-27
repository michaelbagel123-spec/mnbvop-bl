export type StreamlyMediaType = "movie" | "tv";

export type StreamlyServer = {
  id: number;
  name: string;
  url: string;
};

function numericId(value: string | number): string | null {
  const clean = String(value).trim();
  return /^\d{1,12}$/.test(clean) ? clean : null;
}

function safeEpisode(value: string | number, fallback: number): string {
  const parsed = Number.parseInt(String(value), 10);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 9999 ? String(parsed) : String(fallback);
}

/**
 * The 11 legacy iframe endpoints that are actually allowed by the site's
 * frame-src CSP. Ordered by the best available public ad-intrusiveness
 * signals, not by provider ID. Unknown is not the same as ad-free.
 *
 * This only changes the initial preference and fallback order. It does not
 * rewrite any provider URL or claim that a cross-origin player is ad-free.
 */
export function buildStreamlyServers(
  mediaType: StreamlyMediaType,
  mediaId: string | number,
  season: string | number = 1,
  episode: string | number = 1
): StreamlyServer[] {
  const id = numericId(mediaId);
  if (!id) return [];

  const kind = mediaType === "tv" ? "tv" : "movie";
  const s = safeEpisode(season, 1);
  const e = safeEpisode(episode, 1);
  const episodePath = kind === "tv" ? \`/\${s}/\${e}\` : "";

  // Lower observed ad/popup signals first; clearly intrusive providers last.
  // PrimeSrc had zero popups in a recent passive scan (clicks were not tested).
  // Smashy Stream's published FAQ claims its primary server is ad-free.
  // VidRock, XPass and StreamFlix have insufficient reliable ad-behavior data.
  // VidLink has conflicting reports; VidFast has popunder-removal scripts.
  // VidCore's ad-free claim conflicts with independent player observations.
  // VidKing reports ads; VidSrc has click-triggered popups; VidNest reports
  // repeated popups/VAST and redirect complaints.
  return [
    {
      id: 11,
      name: "PrimeSrc",
      url: kind === "tv"
        ? \`https://primesrc.me/embed/tv?tmdb=\${id}&season=\${s}&episode=\${e}\`
        : \`https://primesrc.me/embed/movie?tmdb=\${id}\`
    },
    {
      id: 6,
      name: "Smashy Stream",
      url: \`https://player.smashy.stream/\${kind}/\${id}\${kind === "tv" ? \`?s=\${s}&e=\${e}\` : ""}\`
    },
    {
      id: 9,
      name: "VidRock",
      url: kind === "tv"
        ? \`https://vidrock.net/tv/\${id}/\${s}/\${e}\`
        : \`https://vidrock.net/movie/\${id}\`
    },
    {
      id: 8,
      name: "XPass",
      url: kind === "tv"
        ? \`https://play.xpass.top/e/tv/\${id}/\${s}/\${e}\`
        : \`https://play.xpass.top/e/movie/\${id}\`
    },
    {
      id: 3,
      name: "StreamFlix",
      url: \`https://watch.streamflix.one/\${kind}/\${id}/watch?server=1\${kind === "tv" ? \`&season=\${s}&episode=\${e}\` : ""}\`
    },
    {
      id: 5,
      name: "VidLink Pro",
      url: \`https://vidlink.pro/\${kind}/\${id}\${episodePath}\`
    },
    {
      id: 1,
      name: "VidFast Pro",
      url: \`https://player.vidfast.vc/\${kind}/\${id}\${episodePath}?autoPlay=true&theme=9165FF\`
    },
    {
      id: 7,
      name: "VidCore",
      url: kind === "tv"
        ? \`https://vidcore.org/embed/tv/\${id}/\${s}/\${e}?theme=9165FF\`
        : \`https://vidcore.org/embed/movie/\${id}?theme=9165FF\`
    },
    {
      id: 2,
      name: "VidKing",
      url: \`https://www.vidking.net/embed/\${kind}/\${id}\${episodePath}\`
    },
    {
      id: 4,
      name: "VidSrc To",
      url: \`https://vidsrc.to/embed/\${kind}/\${id}\${episodePath}\`
    },
    {
      id: 10,
      name: "VidNest",
      url: kind === "tv"
        ? \`https://vidnest.fun/tv/\${id}/\${s}/\${e}\`
        : \`https://vidnest.fun/movie/\${id}\`
    }
  ];
}
