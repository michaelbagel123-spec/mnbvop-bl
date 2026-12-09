/**
 * Return true only when a catalogue item explicitly identifies Korean language/origin.
 * Missing metadata is not treated as Korean.
 */
export function isKoreanTitle(item) {
  if (!item || typeof item !== "object") return false;
  const rawLanguage = typeof item.original_language === "string"
    ? item.original_language
    : typeof item.language === "string" ? item.language : "";
  const language = rawLanguage.trim().toLowerCase().replace(/_/g, "-");
  const baseLanguage = language.split("-")[0];
  if (["ko", "kor", "korean"].includes(language) || ["ko", "kor"].includes(baseLanguage)) {
    return true;
  }

  const countries = [
    ...(Array.isArray(item.origin_country) ? item.origin_country : []),
    ...(Array.isArray(item.country) ? item.country : [])
  ];
  return countries.some((country) => {
    if (typeof country !== "string") return false;
    const normalized = country.trim().toLowerCase().replace(/[._-]+/g, " ");
    return ["kr", "kor", "korea", "south korea", "republic of korea"].includes(normalized);
  });
}
