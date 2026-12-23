import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { options, startRun } from "@realms/adventure";
import {
  endPainting,
  places,
  tableModels,
  tablePictures,
  vanguard,
} from "../src/features/adventure/lib/adventureMedia";
import { layPicture } from "../src/features/adventure/lib/painting";
import {
  clampPan,
  focusPosition,
  mapLength,
  mapWidth,
  nodePosition,
  placesAhead,
  roadAt,
  walk,
} from "../src/features/adventure/lib/mapLayout";
import { adventureContent, adventures } from "../src/features/adventure/stores/adventureStore";

const roads = adventures.flatMap((def) =>
  def.nodes.flatMap((from) =>
    from.next.map((id) => [from, def.nodes.find((node) => node.id === id)!] as const),
  ),
);

describe("the war table", () => {
  it("leads every road from its start to its end, and never off the map", () => {
    for (const [from, to] of roads) {
      const [ax, , az] = nodePosition(from),
        [bx, , bz] = nodePosition(to);
      expect(roadAt(from, to, 0)).toEqual([ax, az]);
      expect(roadAt(from, to, 1)).toEqual([bx, bz]);
      for (let t = 0; t <= 1; t += 0.1) {
        const [x, z] = roadAt(from, to, t);
        expect(Math.abs(x)).toBeLessThan(mapWidth / 2);
        expect(Math.abs(z)).toBeLessThan(mapLength / 2);
      }
    }
  });
  it("keeps every walk short", () => {
    for (const [from, to] of roads) {
      const { steps, ms } = walk(from, to);
      expect(steps).toBeGreaterThanOrEqual(2);
      expect(ms).toBeLessThan(1700);
    }
  });
  it("looks at places without leaving the table", () => {
    for (const node of adventures.flatMap((def) => def.nodes))
      expect(clampPan(focusPosition(node))).toBe(focusPosition(node));
  });
  it("knows which places a run can still reach", () => {
    for (const def of adventures) {
      const run = startRun({ def, content: adventureContent, seed: 5, now: 10 }),
        ahead = placesAhead(def, options({ ...run, view: null, queue: [] }, def)),
        final = def.nodes.find((node) => node.type === "final")!;
      expect(ahead.has(final.id)).toBe(true);
      expect(ahead.has(run.at)).toBe(false);
      // Roads only lead on: from the last battle nothing before it can be reached.
      const after = placesAhead(def, [final.id]);
      for (const node of def.nodes)
        if (node.next.includes(final.id)) expect(after.has(node.id)).toBe(false);
    }
  });
});

describe("adventure pictures", () => {
  it("shows every enemy with its painting or with creatures of its deck", () => {
    for (const enemy of adventures.flatMap((def) => def.enemies)) {
      const riders = vanguard(enemy);
      if (!enemy.art) expect(riders.length).toBeGreaterThan(0);
      for (const card of riders) {
        expect(card.type).toBe("creature");
        expect(enemy.deck).toHaveProperty(card.id);
      }
    }
  });
  it("closes every run with a picture", () => {
    for (const def of adventures) {
      const run = startRun({ def, content: adventureContent, seed: 5, now: 10 });
      expect(endPainting(def, { ...run, stage: "over", result: "lost" })).not.toBeNull();
      expect(endPainting(def, { ...run, stage: "over", result: "won" })).not.toBeNull();
    }
  });
  it.each([4 / 3, 16 / 10, 16 / 9, 844 / 390, 21 / 9])("covers a stage of %f", (stage) => {
    for (const { room } of Object.values(places)) {
      const [wide, high, top] = layPicture(room!.wide / room!.high, stage, room);
      expect(wide).toBeGreaterThanOrEqual(1);
      expect(top).toBeLessThanOrEqual(0);
      expect(top + high).toBeGreaterThanOrEqual(1);
      // The cards stay on the cloth.
      expect(top + room!.spot * high).toBeCloseTo(room!.at);
    }
    // A painting has no gap at the top or the sides; below it, there is the text.
    const [wide, high, top] = layPicture(16 / 9, stage);
    expect(wide).toBeCloseTo(1);
    expect(top).toBeLessThanOrEqual(0);
    expect(high).toBeGreaterThanOrEqual(0.74);
  });
  it("has the table and the places among the sources", () => {
    const sources = new URL("../../../assets", import.meta.url).pathname;
    for (const url of [...tablePictures, tableModels, ...Object.values(places).map((p) => p.url)])
      expect(existsSync(sources + url), url).toBe(true);
  });
});
