import { describe, expect, it } from "vitest";
import { phoneStrip } from "../src/features/tutorial/Coach";

const stage = { width: 1165, height: 538 },
  safe = { left: 74, top: 0, right: 74, bottom: 27 },
  hand = { left: 420, top: 385, width: 100, height: 130 },
  enemy = { left: 390, top: 8, width: 130, height: 120 };

describe("phoneStrip", () => {
  it("stands at the top, inside the safe area", () => {
    const strip = phoneStrip([hand], stage, safe);
    expect(strip.top).toBe(6);
    expect(strip.left).toBeGreaterThan(safe.left);
    expect(strip.left + strip.width).toBeLessThan(stage.width - safe.right);
  });
  it("moves below the board for a target at the top and on the opponent's turn", () => {
    const below = stage.height - safe.bottom - 122;
    expect(phoneStrip([enemy], stage, safe).top).toBe(below);
    expect(phoneStrip([], stage, safe, true).top).toBe(below);
  });
  it("takes the middle when there are targets at both ends", () => {
    const strip = phoneStrip([hand, enemy], stage, safe);
    expect(strip.top).toBeGreaterThan(enemy.top + enemy.height);
    expect(strip.top + strip.height).toBeLessThan(hand.top);
  });
  it("does not move for a target it only brushes", () => {
    expect(phoneStrip([{ ...hand, top: 120 }], stage, safe).top).toBe(6);
  });
});
