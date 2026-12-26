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
 * Streamly-compatible third-party embed adapters.
 *
 * These are external iframe endpoints; availability, media rights, and
 * support for TMDB IDs vary by provider and must be verified independently.
 * ALFAMVIES does not host or proxy their media.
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
  const episodePath = kind === "tv" ? `/${s}/${e}` : "";

  // Original providers are kept first; added endpoints are unverified fallbacks.
  return [
    // --- ORIGINAL PROVIDERS ---
    {
      id: 10,
      name: "VidNest",
      url: kind === "tv"
        ? `https://vidnest.fun/tv/${id}/${s}/${e}`
        : `https://vidnest.fun/movie/${id}`
    },
    {
      id: 5,
      name: "VidLink Pro",
      url: `https://vidlink.pro/${kind}/${id}${episodePath}`
    },
    {
      id: 4,
      name: "VidSrc To",
      url: `https://vidsrc.to/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 11,
      name: "PrimeSrc",
      url: kind === "tv"
        ? `https://primesrc.me/embed/tv?tmdb=${id}&season=${s}&episode=${e}`
        : `https://primesrc.me/embed/movie?tmdb=${id}`
    },
    {
      id: 1,
      name: "VidFast Pro",
      url: `https://player.vidfast.vc/${kind}/${id}${episodePath}?autoPlay=true&theme=9165FF`
    },
    {
      id: 8,
      name: "XPass",
      url: kind === "tv"
        ? `https://play.xpass.top/e/tv/${id}/${s}/${e}`
        : `https://play.xpass.top/e/movie/${id}`
    },
    {
      id: 2,
      name: "VidKing",
      url: `https://www.vidking.net/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 3,
      name: "StreamFlix",
      url: `https://watch.streamflix.one/${kind}/${id}/watch?server=1${kind === "tv" ? `&season=${s}&episode=${e}` : ""}`
    },
    {
      id: 6,
      name: "Smashy Stream",
      url: `https://player.smashy.stream/${kind}/${id}${kind === "tv" ? `?s=${s}&e=${e}` : ""}`
    },
    {
      id: 7,
      name: "VidCore",
      url: kind === "tv"
        ? `https://vidcore.org/embed/tv/${id}/${s}/${e}?theme=9165FF`
        : `https://vidcore.org/embed/movie/${id}?theme=9165FF`
    },
    {
      id: 9,
      name: "VidRock",
      url: kind === "tv"
        ? `https://vidrock.net/tv/${id}/${s}/${e}`
        : `https://vidrock.net/movie/${id}`
    },

    // --- ADDITIONAL UNVERIFIED CANDIDATE ENDPOINTS ---
    {
      id: 100,
      name: "VidSrc v2",
      url: `https://vidsrc.v2/api/embed/${kind}/${id}${kind === "tv" ? `?season=${s}&episode=${e}` : ""}`
    },
    {
      id: 101,
      name: "VidSrc CC",
      url: `https://vidsrc.cc/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 102,
      name: "VidSrc Embed",
      url: `https://vidsrc.in/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 200,
      name: "MegaCloud",
      url: `https://megacloud.tv/embed/${kind}/${id}${kind === "tv" ? `?season=${s}&episode=${e}` : ""}`
    },
    {
      id: 201,
      name: "MegaCloud Alt",
      url: `https://embed.megacloud.to/embed/${kind}/${id}${kind === "tv" ? `?season=${s}&episode=${e}` : ""}`
    },
    {
      id: 300,
      name: "Tupie",
      url: `https://tupie.co/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 301,
      name: "Tupie Mirror",
      url: `https://tupie.xyz/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 400,
      name: "2Embed",
      url: `https://www.2embed.cc/embed/${kind}/${id}${kind === "tv" ? `&season=${s}&episode=${e}` : ""}`
    },
    {
      id: 401,
      name: "2Embed Direct",
      url: `https://www.2embed.to/embed/${kind}/${id}${kind === "tv" ? `&season=${s}&episode=${e}` : ""}`
    },
    {
      id: 500,
      name: "PlayerDB",
      url: `https://playerdb.com/embed/${kind}/${id}${kind === "tv" ? `?season=${s}&episode=${e}` : ""}`
    },
    {
      id: 600,
      name: "SuperEmbed",
      url: `https://superembed.cc/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 700,
      name: "Substu",
      url: `https://substu.link/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 800,
      name: "Voe Host",
      url: `https://voe.sx/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 801,
      name: "Mixdrop",
      url: `https://mixdrop.co/e/${kind}/${id}${episodePath}`
    },
    {
      id: 802,
      name: "Doodstream",
      url: `https://dood.ws/e/${kind}/${id}${episodePath}`
    },
    {
      id: 900,
      name: "Upstream",
      url: `https://upstream.to/embed-${kind}-${id}${episodePath}.html`
    },
    {
      id: 901,
      name: "Filemoon",
      url: `https://filemoon.ee/e/${kind}/${id}${episodePath}`
    },
    {
      id: 902,
      name: "StreamTape",
      url: `https://streamtape.com/e/${kind}/${id}${episodePath}`
    },
    {
      id: 1000,
      name: "AnonTo",
      url: `https://anon.to/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 1001,
      name: "Uqload",
      url: `https://uqload.com/embed-${kind}${id}${episodePath}.html`
    },
    {
      id: 1100,
      name: "GogoCDN",
      url: `https://gogocdn.net/load.php?id=${id}&type=${kind}${kind === "tv" ? "&sv=1" : ""}`
    },
    {
      id: 1200,
      name: "JooShare",
      url: `https://jooshare.net/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 1300,
      name: "VidBinge",
      url: `https://vidbinge.com/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 1400,
      name: "FlixMirror",
      url: `https://flixmirror.org/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 1500,
      name: "MovieWeb",
      url: `https://moviweb.app/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 1600,
      name: "WatchHub",
      url: `https://watchhub.one/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 1700,
      name: "Cloud9",
      url: `https://cloud9.cab/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 1800,
      name: "Kuttum",
      url: `https://kuttum.eu/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 1900,
      name: "StreamSB",
      url: `https://streamsb.net/e/${kind}/${id}${episodePath}`
    },
    {
      id: 1901,
      name: "StreamTape Alt",
      url: `https://streamta.pe/e/${kind}/${id}${episodePath}`
    },
    {
      id: 2000,
      name: "Vosni",
      url: `https://vosni.com/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 2100,
      name: "Y2Mate Embed",
      url: `https://y2mate.com/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 2200,
      name: "SaveFrom Helper",
      url: `https://savefrom.net/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 2300,
      name: "Dailymotion",
      url: `https://www.dailymotion.com/embed/video/${id}`
    },
    {
      id: 2400,
      name: "YouTube",
      url: `https://www.youtube.com/embed/${id}`
    },
    {
      id: 2500,
      name: "Vimeo",
      url: `https://player.vimeo.com/video/${id}`
    },
    {
      id: 9999,
      name: "Generic Proxy",
      url: `https://iframe-proxy.example.com/embed?url=https://vidsrc.to/embed/${kind}/${id}${episodePath}`
    }
  ];
}
