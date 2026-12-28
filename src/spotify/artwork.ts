import { asList, asText } from "./fields";

/** Sharp enough for the player without downloading the largest picture. */
const ARTWORK_WIDTH = 200;

/** Picks a picture from the first source that has any. */
export function chooseArtwork(...sources: unknown[]): string | null {
  const images = sources.map(asList).find((list) => list.length > 0) ?? [];
  const pictures = images
    .map(({ url, width }) => ({
      url: asText(url),
      width: typeof width === "number" ? width : 0,
    }))
    .filter(({ url }) => url?.startsWith("https://"))
    // A new list, so sorting it in place is safe. Hermes lacks toSorted().
    .sort((a, b) => a.width - b.width);
  const chosen =
    pictures.find(({ width }) => width >= ARTWORK_WIDTH) ?? pictures.at(-1);
  return chosen?.url ?? null;
}
