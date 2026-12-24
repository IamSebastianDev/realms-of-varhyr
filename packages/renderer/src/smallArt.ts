/** The small copy of a card's art (tools/src/webp-art-plugin.ts writes it into the build), shown until the full one is there. */
export const smallArt = (art: string): string | null =>
  art.includes("/data.webp") ? art.replace("/data.webp", "/small.webp") : null;
