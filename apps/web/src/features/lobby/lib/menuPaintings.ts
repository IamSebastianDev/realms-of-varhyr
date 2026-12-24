import type { Painting } from "./livingPainting";

/** The three ways out of the menu. */
export const morning: Painting = {
    id: "tower-of-the-first-morning",
    glow: [0.705, 0.075, 0.2, 0.34],
  },
  market: Painting = { id: "merchant-of-tris-vale", glow: [0.33, 0.15, 0.17, 0.3] },
  road: Painting = { id: "the-lonely-wanderer", glow: [0.9, 0.08, 0.34, 0.2] };
export const menuPaintings = [morning, market, road];
