import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  arenaView,
  CARD_H,
  CARD_W,
  LANE_PITCH,
  pictureRect,
  project,
  ROW,
  SEATED,
  unproject,
} from "@realms/renderer/arena/camera";
import { arenaFor, arenas } from "@realms/renderer/arena/scene";
import { MAX_CARDS, MAX_LIGHTS } from "@realms/renderer/arena/lighting";

const HEIGHT = 900,
  widths = [1200, 1440, 1600, 1840, 2100];

describe("battlefield camera", () => {
  it.each(widths)("covers a %i px wide stage and keeps every slot in view", (width) => {
    const view = arenaView(width),
      picture = pictureRect(view);
    expect(picture.left).toBeLessThanOrEqual(0);
    expect(picture.top).toBeLessThanOrEqual(0);
    expect(picture.left + picture.width).toBeGreaterThanOrEqual(width);
    expect(picture.top + picture.height).toBeGreaterThanOrEqual(HEIGHT);
    const x = 2 * LANE_PITCH + CARD_W / 2,
      z = ROW + CARD_H / 2;
    expect(project(view, -x, SEATED, z)[0]).toBeGreaterThan(0);
    expect(project(view, x, SEATED, z)[0]).toBeLessThan(width);
    expect(project(view, 0, SEATED, -z)[1]).toBeGreaterThan(0);
  });
  it.each([
    [1165, 538, { left: 74, top: 0, right: 74, bottom: 27 }],
    [1080, 499, { left: 61, top: 0, right: 61, bottom: 27 }],
    [960, 540, { left: 0, top: 0, right: 0, bottom: 0 }],
  ])(
    "covers a phone's %i × %i stage and keeps the slots clear of the notch",
    (width, height, safe) => {
      const view = arenaView(width, height, safe),
        picture = pictureRect(view),
        x = 2 * LANE_PITCH + CARD_W / 2,
        z = ROW + CARD_H / 2;
      expect(picture.left).toBeLessThanOrEqual(0);
      expect(picture.top).toBeLessThanOrEqual(0);
      expect(picture.left + picture.width).toBeGreaterThanOrEqual(width);
      expect(picture.top + picture.height).toBeGreaterThanOrEqual(height);
      expect(project(view, -x, SEATED, z)[0]).toBeGreaterThan(safe.left);
      expect(project(view, x, SEATED, z)[0]).toBeLessThan(width - safe.right);
      expect(project(view, 0, SEATED, -z)[1]).toBeGreaterThan(safe.top);
      // The hand lies below the near row.
      expect(project(view, 0, SEATED, z)[1]).toBeLessThan(height - safe.bottom - 100);
    },
  );
  it("finds the point on the board under a pixel", () => {
    const view = arenaView(1600),
      [px, py] = project(view, 1.3, 0.4, -0.7),
      [x, z] = unproject(view, px, py, 0.4);
    expect(x).toBeCloseTo(1.3);
    expect(z).toBeCloseTo(-0.7);
  });
});
describe.each(arenas)("battlefield $id", (arena) => {
  it("has every picture it asks for", () => {
    for (const url of Object.values(arena.art))
      expect(existsSync(new URL(`../../../public${url}`, import.meta.url)), url).toBe(true);
  });
  it("has room for the light of every fire", () => {
    expect(MAX_CARDS + arena.fires.length).toBeLessThanOrEqual(MAX_LIGHTS);
  });
});
describe("choosing a battlefield", () => {
  const ids = Array.from({ length: 400 }, (_, i) => `match-${i}`);
  it("stays the same for a match", () => {
    for (const id of ids) expect(arenaFor(id)).toBe(arenaFor(id));
  });
  it("gives every battlefield its turn", () => {
    for (const arena of arenas) {
      const share = ids.filter((id) => arenaFor(id) === arena).length / ids.length;
      expect(share, arena.id).toBeGreaterThan(0.6 / arenas.length);
    }
  });
});
