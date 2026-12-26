import en from "../i18n/en.json" with { type: "json" };
import type { Key, Text } from "./language";

/** Kinds of shops with a word of their own, `shop.kind.*`. */
export const KINDS = ["restaurant", "cafe", "fast_food", "clothes", "convenience", "hairdresser", "bar", "beauty", "pub", "bank", "supermarket", "pharmacy", "bakery"];
/** OpenStreetMap's other names for the same thing. */
const SAME: Record<string, string> = { detached: "house", semidetached_house: "house", terrace: "house", apartment: "apartments", flats: "apartments", company: "office", public_building: "public", garages: "garage" };
/** These say nothing to a visitor. `civic` is anything from a hotel or a shop to a convent. */
const EMPTY = ["yes", "civic"];
/** What a building is, such as "Clinic", in the visitor's language. A rare kind without a word stays as OpenStreetMap writes it, in English. */
export const kindOf = (use: string | undefined, { t }: Text): string | undefined => {
  if (!use || EMPTY.includes(use)) return;
  const kind = SAME[use] ?? use;
  return `use.${kind}` in en ? t(`use.${kind}` as Key) : KINDS.includes(kind) ? t(`shop.kind.${kind}` as Key) : kind.replaceAll("_", " ");
};
