export type KoreanLanguageMetadata = {
  original_language?: string | null;
  origin_country?: string[] | null;
  language?: string | null;
  country?: string[] | null;
};
export function isKoreanTitle(item: KoreanLanguageMetadata | null | undefined): boolean;
