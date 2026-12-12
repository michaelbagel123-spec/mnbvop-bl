/**
 * Read-only anime dub-availability metadata from MyDubList.
 *
 * MyDubList publishes a CC BY 4.0 JSON dataset. It reports that a title has
 * a dub in a language; it does NOT deliver the audio file, prove distribution
 * rights, or verify the dub's recording provenance. MANGO never treats this
 * metadata as a playable audio track.
 */
export const MYDUBLIST_SOURCE_URL = "https://mydublist.com";
export const MYDUBLIST_DATASET_URL = "https://github.com/Joelis57/MyDubList";
export const MYDUBLIST_ATTRIBUTION =
  "Dub data © MyDubList — https://mydublist.com — CC BY 4.0";

export const MYDUBLIST_LANGUAGES = [
  { code: "it", label: "Italian", slug: "italian" },
  { code: "en", label: "English", slug: "english" },
  { code: "de", label: "German", slug: "german" },
  { code: "fr", label: "French", slug: "french" },
  { code: "es", label: "Spanish", slug: "spanish" },
  { code: "ru", label: "Russian", slug: "russian" }
] as const;

export type MyDubListLanguageCode = (typeof MYDUBLIST_LANGUAGES)[number]["code"];
export type MyDubListConfidence = "very-high" | "high" | "normal" | "low" | "partial" | "not-listed";

export type MyDubListLanguageStatus = {
  code: MyDubListLanguageCode;
  language: string;
  confidence: MyDubListConfidence;
  listed: boolean;
};

export type MyDubListAvailability = {
  source: "MyDubList";
  sourceUrl: string;
  datasetUrl: string;
  attribution: string;
  anilistId: number;
  malIds: number[];
  languages: MyDubListLanguageStatus[];
  note: string;
};

type DatasetFile = {
  _license?: string;
  _attribution?: string;
  language?: string;
  dubbed?: Array<number | string>;
  partial?: Array<number | string>;
};

type AniListMapping = { mal_id?: number; anilist_id?: number };

const RAW_BASE =
  "https://raw.githubusercontent.com/Joelis57/MyDubList/main/dubs";

function asIdSet(values: unknown): Set<number> {
  if (!Array.isArray(values)) return new Set<number>();
  return new Set(
    values
      .map((value) => Number(value))
      .filter((value) => Number.isSafeInteger(value) && value > 0)
  );
}

async function readJson<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${RAW_BASE}/${path}`, {
      headers: { Accept: "application/json,text/plain;q=0.9" },
      next: { revalidate: 21600 }
    });
    if (!response.ok) return null;
    return await response.json() as T;
  } catch {
    return null;
  }
}

async function findMalIdsForAniListId(anilistId: number): Promise<number[]> {
  try {
    const response = await fetch(`${RAW_BASE}/mappings/mappings_anilist.jsonl`, {
      headers: { Accept: "text/plain" },
      next: { revalidate: 21600 }
    });
    if (!response.ok) return [];

    const text = await response.text();
    const matches = new Set<number>();
    for (const line of text.split("\n")) {
      if (!line) continue;
      try {
        const entry = JSON.parse(line) as AniListMapping;
        if (entry.anilist_id !== anilistId) continue;
        const malId = Number(entry.mal_id);
        if (Number.isSafeInteger(malId) && malId > 0) matches.add(malId);
      } catch {
        // Ignore malformed lines; the upstream file is JSONL.
      }
    }
    return [...matches];
  } catch {
    return [];
  }
}

function statusForIds(
  malIds: number[],
  tiers: {
    veryHigh: DatasetFile | null;
    high: DatasetFile | null;
    normal: DatasetFile | null;
    low: DatasetFile | null;
  }
): MyDubListConfidence {
  const veryHighDubbed = asIdSet(tiers.veryHigh?.dubbed);
  const highDubbed = asIdSet(tiers.high?.dubbed);
  const normalDubbed = asIdSet(tiers.normal?.dubbed);
  const lowDubbed = asIdSet(tiers.low?.dubbed);
  const partial = new Set([
    ...asIdSet(tiers.veryHigh?.partial),
    ...asIdSet(tiers.high?.partial),
    ...asIdSet(tiers.normal?.partial),
    ...asIdSet(tiers.low?.partial)
  ]);

  // MyDubList explicitly excludes partial entries from all confidence tiers.
  if (malIds.some((id) => partial.has(id))) return "partial";
  if (malIds.some((id) => veryHighDubbed.has(id))) return "very-high";
  if (malIds.some((id) => highDubbed.has(id))) return "high";
  if (malIds.some((id) => normalDubbed.has(id))) return "normal";
  if (malIds.some((id) => lowDubbed.has(id))) return "low";
  return "not-listed";
}

export async function getMyDubListAvailability(
  anilistId: number
): Promise<MyDubListAvailability> {
  const malIds = await findMalIdsForAniListId(anilistId);

  const datasets = await Promise.all(MYDUBLIST_LANGUAGES.map(async (language) => {
    const [veryHigh, high, normal, low] = await Promise.all([
      readJson<DatasetFile>(`confidence/very-high/dubbed_${language.slug}.json`),
      readJson<DatasetFile>(`confidence/high/dubbed_${language.slug}.json`),
      readJson<DatasetFile>(`confidence/normal/dubbed_${language.slug}.json`),
      readJson<DatasetFile>(`confidence/low/dubbed_${language.slug}.json`)
    ]);

    // Do not rely on an unexpected source file or an altered licence header.
    const validVeryHigh = veryHigh?._license?.includes("CC BY 4.0") ? veryHigh : null;
    const validHigh = high?._license?.includes("CC BY 4.0") ? high : null;
    const validNormal = normal?._license?.includes("CC BY 4.0") ? normal : null;
    const validLow = low?._license?.includes("CC BY 4.0") ? low : null;
    const confidence = malIds.length
      ? statusForIds(malIds, {
          veryHigh: validVeryHigh,
          high: validHigh,
          normal: validNormal,
          low: validLow
        })
      : "not-listed";

    return {
      code: language.code,
      language: language.label,
      confidence,
      listed: confidence !== "not-listed"
    } satisfies MyDubListLanguageStatus;
  }));

  return {
    source: "MyDubList",
    sourceUrl: MYDUBLIST_SOURCE_URL,
    datasetUrl: MYDUBLIST_DATASET_URL,
    attribution: MYDUBLIST_ATTRIBUTION,
    anilistId,
    malIds,
    languages: datasets,
    note: "Availability metadata only. MyDubList does not supply audio files or verify that an audio track is present, human-recorded, or licensed for ALFAMVIES."
  };
}
