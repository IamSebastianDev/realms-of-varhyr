import { registry } from "@realms/content";
import type { CardDefinition, GameState, PlayerId } from "@realms/contracts";
import { leanings, showcaseOf } from "../../decks/components/DeckShelf";

/** How one side is introduced before a match. Without cards its deck is a secret and only its sleeves are shown. */
export type Champion = { cards: CardDefinition[]; faction: string | null };

/** The match has not begun: nobody has moved and the opening hand is still being chosen. */
export const isFresh = (state: GameState, moves: number) =>
  !moves && state.turn === 1 && !state.outcome && state.pending?.kind === "mulligan";

/** The cards a side rides under: those its player put on the deck box, otherwise the rarest. */
export function championOf(
  state: GameState,
  player: PlayerId,
  { secret, showcase }: { secret: boolean; showcase?: string[] },
): Champion {
  const cards = secret
    ? []
    : Object.values(state.cards)
        .filter((card) => card.owner === player && registry.cards[card.definitionId])
        .map((card) => card.definitionId);
  if (!cards.length) return { cards: [], faction: null };
  return {
    cards: showcaseOf({ id: "", name: "", cards, showcase }),
    faction: leanings(cards)[0] ?? null,
  };
}
