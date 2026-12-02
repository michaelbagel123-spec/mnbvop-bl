type ArchiveFile = {
  name?: string;
  format?: string;
  source?: string;
  private?: string;
  size?: string;
};

type ArchiveMetadata = {
  identifier?: string;
  title?: string;
  year?: string;
  licenseurl?: string;
  license?: string;
  rights?: string;
  description?: string;
};

type ArchiveMetadataResponse = {
  metadata?: ArchiveMetadata;
  files?: ArchiveFile[];
};

export type OpenFilm = {
  id: string;
  archiveId: string;
  title: string;
  year?: string;
  posterUrl: null;
  overview: string;
  videoUrl: string;
  pageUrl: string;
  licenseName: string;
  licenseUrl: string;
};

function approvedLicense(metadata: ArchiveMetadata): { name: string; url: string } | null {
  const url = String(metadata.licenseurl || metadata.license || "").trim();
  const rights = String(metadata.rights || "").trim();
  const combined = (url + " " + rights).toLowerCase();

  if (
    combined.includes("creativecommons.org/publicdomain/mark") ||
    combined.includes("creativecommons.org/publicdomain/zero") ||
    combined.includes("creativecommons.org/licenses/zero") ||
    /\bpublic domain\b/i.test(rights)
  ) {
    return { name: "Public domain / CC0", url: url || "https://creativecommons.org/publicdomain/zero/1.0/" };
  }

  if (/creativecommons\.org\/licenses\/by-sa\//i.test(url)) {
    return { name: "Creative Commons Attribution-ShareAlike", url };
  }

  if (/creativecommons\.org\/licenses\/by\//i.test(url)) {
    return { name: "Creative Commons Attribution", url };
  }

  // Unknown, non-commercial, or otherwise restricted rights are not treated as playable.
  return null;
}

function playableFile(files: ArchiveFile[]): ArchiveFile | null {
  const candidates = files.filter((file) => {
    const name = String(file.name || "").toLowerCase();
    const format = String(file.format || "").toLowerCase();
    return (
      !file.private &&
      !name.endsWith("_thumb.jpg") &&
      (name.endsWith(".mp4") || name.endsWith(".webm") || name.endsWith(".m4v")) &&
      (format.includes("mpeg4") || format.includes("mp4") || format.includes("webm") || name.endsWith(".mp4") || name.endsWith(".webm") || name.endsWith(".m4v"))
    );
  });

  candidates.sort((a, b) => {
    const aMp4 = String(a.name || "").toLowerCase().endsWith(".mp4") ? 1 : 0;
    const bMp4 = String(b.name || "").toLowerCase().endsWith(".mp4") ? 1 : 0;
    return bMp4 - aMp4;
  });

  return candidates[0] || null;
}

function encodeArchivePath(name: string): string {
  return name.split("/").map((part) => encodeURIComponent(part)).join("/");
}

export async function getOpenFilm(identifier: string): Promise<OpenFilm | null> {
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(identifier)) return null;

  try {
    const response = await fetch("https://archive.org/metadata/" + encodeURIComponent(identifier), {
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) return null;

    const data = (await response.json()) as ArchiveMetadataResponse;
    const metadata = data.metadata || {};
    const license = approvedLicense(metadata);
    const file = playableFile(data.files || []);
    if (!license || !file?.name) return null;

    const title = String(metadata.title || identifier);
    return {
      id: "archive:" + identifier,
      archiveId: identifier,
      title,
      year: metadata.year ? String(metadata.year) : undefined,
      posterUrl: null,
      overview: "Open-license film hosted by the Internet Archive.",
      videoUrl: "https://archive.org/download/" + encodeURIComponent(identifier) + "/" + encodeArchivePath(file.name),
      pageUrl: "https://archive.org/details/" + encodeURIComponent(identifier),
      licenseName: license.name,
      licenseUrl: license.url
    };
  } catch {
    return null;
  }
}

export async function searchOpenFilms(query: string, limit = 8): Promise<OpenFilm[]> {
  const clean = query.trim().slice(0, 100);
  const titleClause = clean
    ? ' AND title:"' + clean.replace(/\\/g, " ").replace(/"/g, " ") + '"'
    : "";

  const search = new URL("https://archive.org/advancedsearch.php");
  search.searchParams.set("q", "mediatype:movies" + titleClause);
  search.searchParams.append("fl[]", "identifier");
  search.searchParams.append("fl[]", "title");
  search.searchParams.append("fl[]", "year");
  search.searchParams.set("rows", String(Math.max(1, Math.min(limit * 4, 40))));
  search.searchParams.set("page", "1");
  search.searchParams.set("output", "json");
  search.searchParams.set("sort[]", "downloads desc");

  try {
    const response = await fetch(search, {
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return [];

    const payload = (await response.json()) as {
      response?: { docs?: Array<{ identifier?: string }> };
    };
    const identifiers = (payload.response?.docs || [])
      .map((item) => item.identifier)
      .filter((value): value is string => Boolean(value))
      .slice(0, limit * 3);

    const films = await Promise.all(identifiers.map((id) => getOpenFilm(id)));
    return films.filter((film): film is OpenFilm => Boolean(film)).slice(0, limit);
  } catch {
    return [];
  }
}
