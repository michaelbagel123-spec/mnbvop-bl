/**
 * MANGO exposes exactly the five dub languages requested by ALFAMVIES:
 * German, Italian, French, Spanish and Russian.
 *
 * Keep this allowlist shared by the player and the server-side partner feed.
 * Region-qualified BCP-47 tags (for example es-ES or es-MX) map to their
 * primary language code; unrelated languages are never surfaced by MANGO.
 */
export const MANGO_DUB_LANGUAGES = [
  { code: "de", label: "German", flag: "🇩🇪", aliases: ["deu", "ger", "german", "deutsch"] },
  { code: "it", label: "Italian", flag: "🇮🇹", aliases: ["ita", "italian", "italiano"] },
  { code: "fr", label: "French", flag: "🇫🇷", aliases: ["fra", "fre", "french", "français", "francais"] },
  { code: "es", label: "Spanish", flag: "🇪🇸", aliases: ["spa", "spanish", "español", "espanol"] },
  { code: "ru", label: "Russian", flag: "🇷🇺", aliases: ["rus", "russian", "русский"] }
] as const;

export const MANGO_DUB_LANGUAGE_CODES = new Set<string>(
  MANGO_DUB_LANGUAGES.map((language) => language.code)
);

export function isMangoDubLanguage(language: string): boolean {
  const primaryCode = language.trim().toLowerCase().replace(/_/g, "-").split("-")[0];
  return MANGO_DUB_LANGUAGE_CODES.has(primaryCode);
}
