import { describe, expect, it } from "vitest";
import { registry } from "@realms/content";
import type { GameEvent, GameState } from "@realms/contracts";
import { championOf, isFresh } from "../src/features/match/lib/faceOff";
import { decidingCard } from "../src/features/match/lib/matchStats";
import { rarest } from "../src/features/decks/components/DeckShelf";

const creatures = Object.values(registry.cards).filter((card) => card.type === "creature"),
  [mine, second, theirs] = creatures;

const event = (id: number, entry: Partial<GameEvent>) =>
  ({ id: String(id), message: "", ...entry }) as unknown as GameEvent;

/** Only what the opening and the summary read. */
const match = (entry: object) =>
  ({
    turn: 1,
    outcome: null,
    pending: null,
    cards: {
      a: { id: "a", definitionId: mine.id, owner: "p1" },
      b: { id: "b", definitionId: second.id, owner: "p1" },
      c: { id: "c", definitionId: theirs.id, owner: "p2" },
    },
    players: { p1: { life: 4, board: [] }, p2: { life: 0, board: [] } },
    events: [],
    ...entry,
  }) as unknown as GameState;

describe("the card that decided a match", () => {
  const won = { outcome: "p1", outcomeReason: "life" };

  it("is the one that took the last life, not one that struck afterwards", () => {
    const state = match({
      ...won,
      players: { p1: { life: 4, board: [] }, p2: { life: -2, board: [] } },
      events: [
        event(1, {
          type: "damage.dealt",
          target: "p2",
          amount: 3,
          message: `3 damage from ${mine.name}.`,
        }),
        event(2, {
          type: "damage.dealt",
          target: "p2",
          amount: 2,
          message: `2 damage from ${second.name}.`,
        }),
      ],
    });
    expect(decidingCard(state, registry)).toEqual({ card: mine, blow: true });
  });

  it("is the busiest attacker when nobody struck a last blow", () => {
    const attack = (id: number, cardId: string) =>
      event(id, { type: "creature.attacked", player: "p1", cardId });
    const state = match({
      ...won,
      outcomeReason: "concede",
      events: [attack(1, "a"), attack(2, "b"), attack(3, "b")],
    });
    expect(decidingCard(state, registry)).toEqual({ card: second, blow: false });
  });

  it("is nobody in a draw, or when the winner never played a card", () => {
    expect(decidingCard(match({ outcome: "draw", outcomeReason: "life" }), registry)).toBeNull();
    expect(decidingCard(match({ ...won, outcomeReason: "concede" }), registry)).toBeNull();
  });
});

describe("the face-off before a match", () => {
  it("only opens a match nobody has moved in", () => {
    const fresh = match({ pending: { kind: "mulligan" } });
    expect(isFresh(fresh, 0)).toBe(true);
    expect(isFresh(fresh, 1)).toBe(false);
    expect(isFresh(match({ pending: null }), 0)).toBe(false);
  });

  it("shows a side's rarest cards, or the ones its player picked", () => {
    const state = match({});
    expect(championOf(state, "p1", { secret: false }).cards).toEqual(rarest([mine.id, second.id]));
    expect(championOf(state, "p1", { secret: false, showcase: [second.id] }).cards).toEqual([
      second,
    ]);
    expect(championOf(state, "p2", { secret: false }).cards).toEqual([theirs]);
  });

  it("gives nothing away about a secret deck", () => {
    expect(championOf(match({}), "p2", { secret: true })).toEqual({ cards: [], faction: null });
  });
});
