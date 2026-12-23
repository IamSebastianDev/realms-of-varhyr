import { describe, expect, it } from "vitest";
import type { GameState } from "@realms/contracts";
import { registry } from "@realms/content";
import {
  buildArrival,
  landingTime,
  TOUCHDOWN,
  type Landing,
} from "../src/features/match/lib/combatReplay";
import { landAt } from "../src/features/match/lib/cardMotion";
import { elementColor, elementOf } from "../src/features/match/lib/fx/elements";

const landing = (extra: Partial<Landing> = {}): Landing => ({
  x: 220,
  y: 340,
  s: 1.2,
  pitch: 0.2,
  roll: -0.1,
  weight: 0.6,
  legend: false,
  ...extra,
});

describe("a card coming to the board", () => {
  it.each([false, true])(
    "starts where it was let go and ends in its slot (legend: %s)",
    (legend) => {
      const from = landing({ legend }),
        total = landingTime(from),
        first = landAt(from, 0),
        last = landAt(from, total);
      expect([first.x, first.y, first.s]).toEqual([220, 340, 1.2]);
      expect(last.x).toBeCloseTo(0, 5);
      expect(last.y).toBeCloseTo(0, 5);
      expect(last.s).toBeCloseTo(1, 5);
      expect(last.h ?? 0).toBeLessThan(0.01);
    },
  );
  it("is in the air until it touches down, and never below the board", () => {
    for (const from of [landing(), landing({ legend: true, weight: 1.4 })]) {
      const total = landingTime(from);
      for (let u = 0.01; u <= 1; u += 0.02) {
        const pose = landAt(from, u * total);
        expect(pose.h ?? 0).toBeGreaterThanOrEqual(-1e-9);
        expect(!!pose.lift).toBe(u < TOUCHDOWN);
      }
    }
  });
  it("gives a legend more time", () => {
    expect(landingTime(landing({ legend: true }))).toBeGreaterThan(landingTime(landing()));
  });
  it("shows it untired until it lies there, and leaves the state it was given alone", () => {
    const table = {
      cards: { a: { zone: "board", slot: 2, controller: "p1", exhausted: true } },
      players: {},
    } as unknown as GameState;
    const [step] = buildArrival(table, { a: landing() });
    expect(step.state.cards.a.exhausted).toBe(false);
    expect(table.cards.a.exhausted).toBe(true);
    expect(buildArrival(table, {})).toEqual([]);
  });
});

describe("the look of a spell", () => {
  it("finds one for every spell", () => {
    for (const card of Object.values(registry.cards).filter((c) => c.type === "spell"))
      expect(elementColor[elementOf(card)], card.id).toBeDefined();
  });
});
