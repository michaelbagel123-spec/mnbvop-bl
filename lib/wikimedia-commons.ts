type CommonsMetadataValue = { value?: string };
type CommonsMetadata = Record<string, CommonsMetadataValue | undefined>;

type CommonsImageInfo = {
  url?: string;
  thumburl?: string;
  descriptionurl?: string;
  mime?: string;
  size?: number;
  extmetadata?: CommonsMetadata;
};

type CommonsPage = {
  pageid?: number;
  title?: string;
  imageinfo?: CommonsImageInfo[];
};

type CommonsApiResponse = {
  query?: { pages?: Record<string, CommonsPage> };
};

export type CommonsCategory = "movie" | "series" | "anime" | "cartoon" | "documentary";

export type CommonsFilm = {
  id: string;
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  videoUrl: string;
  pageUrl: string;
  licenseName: string;
  licenseUrl: string;
  attribution: string;
};

const API = "https://commons.wikimedia.org/w/api.php";
const USER_AGENT = "ALFAMVIES/1.0 (https://github.com/michaelbagel123-spec/mnbvop-bl)";
const MAX_FILE_BYTES = 2_000_000_000;

const ALLOWED_LICENSES = new Set([
  "cc-by-3.0",
  "cc-by-4.0",
  "cc-by-sa-3.0",
  "cc-by-sa-4.0",
  "cc0"
]);

function value(metadata: CommonsMetadata | undefined, key: string): string {
  return String(metadata?.[key]?.value || "").trim();
}

function plainText(input: string): string {
  return input
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 900);
}

function titleFromFileName(fileName: string): string {
  return fileName
    .replace(/^File:/i, "")
    .replace(/\.(webm|mp4)$/i, "")
    .replace(/[_]+/g, " ")
    .trim();
}

function licenseDetails(metadata: CommonsMetadata | undefined): { name: string; url: string } | null {
  const code = value(metadata, "License").toLowerCase();
  const shortName = value(metadata, "LicenseShortName");
  const normalizedShort = shortName.toLowerCase().replace(/\s+/g, "-");
  const license = ALLOWED_LICENSES.has(code) ? code
    : ALLOWED_LICENSES.has(normalizedShort) ? normalizedShort
    : null;

  if (!license) return null;

  const suppliedUrl = value(metadata, "LicenseUrl");
  const url = suppliedUrl || (license === "cc0"
    ? "https://creativecommons.org/publicdomain/zero/1.0/"
    : "");
  if (!url.startsWith("https://creativecommons.org/")) return null;

  return {
    name: shortName || license.toUpperCase(),
    url
  };
}

function isRejectedSource(metadata: CommonsMetadata | undefined): boolean {
  const artist = value(metadata, "Artist");
  const credit = value(metadata, "Credit");
  const categories = value(metadata, "Categories");
  const restrictions = value(metadata, "Restrictions");
  const evidence = [artist, credit, categories].join("\n").toLowerCase();

  return /youtube|youtu\.be|archive\.org|internet archive/.test(evidence) ||
    /license review needed|youtube videos review needed/.test(categories.toLowerCase()) ||
    Boolean(restrictions);
}

function asCommonsFilm(page: CommonsPage): CommonsFilm | null {
  const info = page.imageinfo?.[0];
  const metadata = info?.extmetadata;
  const mediaUrl = info?.url || "";
  const pageUrl = info?.descriptionurl || "";
  const title = titleFromFileName(page.title || "");

  if (!page.pageid || !title || !info || !metadata) return null;
  if (!/^https:\/\/upload\.wikimedia\.org\//i.test(mediaUrl)) return null;
  if (!/^https:\/\/commons\.wikimedia\.org\/wiki\//i.test(pageUrl)) return null;
  if (!/\.(mp4|webm)(?:[?#]|$)/i.test(mediaUrl)) return null;
  if (info.mime !== "video/mp4" && info.mime !== "video/webm") return null;
  if (typeof info.size === "number" && (info.size <= 0 || info.size > MAX_FILE_BYTES)) return null;
  const description = value(metadata, "ImageDescription");
  const categories = value(metadata, "Categories");
  const contentEvidence = [title, description, categories].join(" ");
  if (/\b(trailer|teaser|preview|clips?|excerpt|fragment|sample|selection|backstage|advertisement|advertising|promo)\b|commercial spot/i.test(contentEvidence)) return null;
  if (isRejectedSource(metadata)) return null;

  const license = licenseDetails(metadata);
  if (!license) return null;

  const artist = plainText(value(metadata, "Artist"));
  const credit = plainText(value(metadata, "Credit"));
  const attribution = artist || credit;
  if (!attribution) return null;

  const descriptionText = plainText(description);
  const originalDate = value(metadata, "DateTimeOriginal") || value(metadata, "DateTime");
  const yearMatch = originalDate.match(/(?:18|19|20)\d{2}/) || title.match(/\b((?:18|19|20)\d{2})\b/);

  return {
    id: "commons:" + page.pageid,
    title,
    year: yearMatch?.[0] || "",
    overview: descriptionText || "Openly licensed video hosted on Wikimedia Commons.",
    poster: info.thumburl || null,
    videoUrl: mediaUrl,
    pageUrl,
    licenseName: license.name,
    licenseUrl: license.url,
    attribution
  };
}

async function commonsRequest<T>(params: Record<string, string>): Promise<T | null> {
  const url = new URL(API);
  for (const [key, val] of Object.entries(params)) url.searchParams.set(key, val);

  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return null;
    return await response.json() as T;
  } catch {
    return null;
  }
}

function categorySearchTerm(category: CommonsCategory): string {
  if (category === "documentary") return "documentary";
  if (category === "anime" || category === "cartoon") return "animation";
  return "film";
}

export async function searchWikimediaCommonsFilms(
  query: string,
  category: CommonsCategory,
  limit = 8
): Promise<CommonsFilm[]> {
  const clean = query.trim().slice(0, 100);
  if (!clean || category === "series") return [];

  const termAlreadyPresent = category === "documentary"
    ? /\bdocumentary\b/i.test(clean)
    : category === "anime" || category === "cartoon"
      ? /\b(animation|animated|anime|cartoon)\b/i.test(clean)
      : /\b(film|movie)\b/i.test(clean);
  const searchText = clean + (termAlreadyPresent ? "" : " " + categorySearchTerm(category)) + " filetype:video";

  const data = await commonsRequest<CommonsApiResponse>({
    action: "query",
    generator: "search",
    gsrsearch: searchText,
    gsrnamespace: "6",
    gsrlimit: String(Math.max(8, Math.min(50, limit * 5))),
    prop: "imageinfo",
    iiprop: "url|extmetadata|mime|size",
    iiurlwidth: "500",
    format: "json"
  });

  const pages = Object.values(data?.query?.pages || {});
  const results = pages
    .map(asCommonsFilm)
    .filter((film): film is CommonsFilm => film !== null);

  const seen = new Set<string>();
  return results.filter((film) => {
    const key = film.title.toLocaleLowerCase() + "|" + film.year;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, Math.max(1, Math.min(20, limit)));
}

export async function getWikimediaCommonsFilm(pageId: string): Promise<CommonsFilm | null> {
  if (!/^\d{1,12}$/.test(pageId)) return null;

  const data = await commonsRequest<CommonsApiResponse>({
    action: "query",
    pageids: pageId,
    prop: "imageinfo",
    iiprop: "url|extmetadata|mime|size",
    iiurlwidth: "500",
    format: "json"
  });

  const page = Object.values(data?.query?.pages || {})[0];
  return page ? asCommonsFilm(page) : null;
}

export async function findWikimediaCommonsFilm(title: string, year = ""): Promise<CommonsFilm | null> {
  const cleanTitle = title.trim();
  if (!cleanTitle) return null;

  const matches = await searchWikimediaCommonsFilms(cleanTitle, "movie", 20);
  const normalize = (input: string) => input.toLocaleLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const expected = normalize(cleanTitle);

  return matches.find((film) => {
    const candidate = normalize(film.title).replace(/\b(?:18|19|20)\d{2}\b/g, "").trim();
    const titleMatch = candidate === expected ||
      candidate.startsWith(expected + " ") ||
      candidate.endsWith(" " + expected);
    if (!titleMatch) return false;
    if (!year || !film.year) return true;
    const expectedYear = Number(year);
    const candidateYear = Number(film.year);
    return Number.isFinite(expectedYear) && Number.isFinite(candidateYear) &&
      Math.abs(expectedYear - candidateYear) <= 1;
  }) || null;
}
