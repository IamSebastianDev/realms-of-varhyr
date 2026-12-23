import type {
  CardDefinition,
  LegalActions,
  PlayerId,
  PlayerView,
  Registry,
} from "@realms/contracts";

export type PlayDraft = {
  cardId: string;
  slot?: number;
  consume?: string;
  target?: string;
  /** The chosen mode of a modal spell. */ mode?: number;
};
/** The legal options of a play, narrowed to the chosen mode for a modal spell. */
export function modeLegal(
  legal: LegalActions["playable"][number],
  mode: number | undefined,
): LegalActions["playable"][number] {
  const chosen = mode === undefined ? undefined : legal.modes?.find((m) => m.mode === mode);
  return chosen
    ? {
        ...legal,
        targets: chosen.targets,
        requiresTarget: chosen.requiresTarget,
        slots: chosen.slots,
      }
    : legal;
}
export type DropZone = { player: PlayerId; slot?: number; area?: "battlefield" | "player" };
export type DropPlay = PlayDraft & { target?: string };

type DropBounds = { left: number; top: number; width: number; height: number };
type DropLayout = {
  board: DropBounds | null;
  slots: { player: PlayerId; slot: number; x: number; y: number; width: number; height: number }[];
  players: Partial<Record<PlayerId, DropBounds>>;
};

/** How far beside a slot, in stage pixels, a card may be let go and still lands in it. */
const NEAR = 18;
/** Precise slots win, then the nearest one close by; spells accept the gaps between them and the whole player panel. */
export function hitDropZone(
  point: { x: number; y: number },
  viewer: PlayerId,
  layout: DropLayout,
  spell = false,
): DropZone | null {
  const contains = (rect: DropBounds) =>
    point.x >= rect.left &&
    point.x <= rect.left + rect.width &&
    point.y >= rect.top &&
    point.y <= rect.top + rect.height;
  const board = layout.board;
  if (board && contains(board)) {
    const slot = layout.slots.find((slot) =>
      contains({
        left: board.left + slot.x,
        top: board.top + slot.y,
        width: slot.width,
        height: slot.height,
      }),
    );
    if (slot) return { player: slot.player, slot: slot.slot };
    if (spell)
      return {
        player: point.y >= board.top + board.height / 2 ? viewer : viewer === "p1" ? "p2" : "p1",
        area: "battlefield",
      };
    const near = layout.slots
      .map((slot) => ({
        slot,
        x: Math.max(board.left + slot.x - point.x, point.x - board.left - slot.x - slot.width, 0),
        y: Math.max(board.top + slot.y - point.y, point.y - board.top - slot.y - slot.height, 0),
      }))
      .filter(({ x, y }) => Math.max(x, y) <= NEAR)
      .sort((a, b) => a.x + a.y - b.x - b.y)[0]?.slot;
    if (near) return { player: near.player, slot: near.slot };
  }
  for (const player of ["p1", "p2"] as const) {
    const bounds = layout.players[player];
    if (bounds && contains(bounds)) return { player, area: "player" };
  }
  return null;
}

/** A field card's permanent position is chosen before its deployment target. */
export function nextPlayStage(
  card: CardDefinition,
  legal: LegalActions["playable"][number],
  draft: PlayDraft,
  placement = false,
): "mode" | "consume" | "position" | "target" | "none" {
  // A modal spell asks which effect first; targets and positions depend on it.
  if (legal.modes && draft.mode === undefined) return "mode";
  legal = modeLegal(legal, draft.mode);
  if (legal.consumes.length && !draft.consume) return "consume";
  if (card.type !== "spell" && draft.slot === undefined) return "position";
  if (legal.requiresTarget && !draft.target) return "target";
  // A spell that places a card (Raise) picks its card from the pile first, then the position.
  return placement && draft.slot === undefined ? "position" : "none";
}

// UI gestures use the engine's projected legal actions; they never invent legality.
export function resolveDrop(
  view: PlayerView,
  viewer: PlayerId,
  registry: Registry,
  cardId: string,
  zone: DropZone | null,
): DropPlay | null {
  const card = view.cards[cardId],
    legal = view.legal.playable.find((a) => a.cardId === cardId);
  if (!zone || !card || card.zone !== "hand" || !legal) return null;
  const definition = registry.cards[card.definitionId];
  const occupant =
    zone.slot === undefined
      ? zone.area === "battlefield"
        ? null
        : zone.player
      : view.players[zone.player].board[zone.slot];
  if (definition.type === "spell") {
    // A modal spell picks its effect after the drop.
    if (legal.modes) return { cardId };
    if (definition.cast?.some((b) => registry.abilities[b.id].placement)) {
      // Preserve an explicit legal position; otherwise choose the pile target and its position after dropping.
      return zone.player === viewer &&
        zone.slot !== undefined &&
        !occupant &&
        legal.slots.includes(zone.slot)
        ? { cardId, slot: zone.slot }
        : { cardId };
    }
    if (legal.requiresTarget && occupant && legal.targets.includes(occupant))
      return { cardId, target: occupant };
    // An imprecise drop starts target selection. Never guess a creature or turn a battlefield gap into player damage.
    return { cardId };
  }
  if (zone.player !== viewer || zone.slot === undefined) return null;
  if (legal.consumes.length) {
    // Dropping onto a friendly creature explicitly pays Consume and reuses its slot.
    return occupant && legal.consumes.includes(occupant)
      ? { cardId, slot: zone.slot, consume: occupant }
      : null;
  }
  return !occupant && legal.slots.includes(zone.slot) ? { cardId, slot: zone.slot } : null;
}

/** Dragging a ready attacker onto an enemy-row position targets that lane, if the engine lists it and no other attacker has it. */
export function resolveLaneDrop(
  view: PlayerView,
  viewer: PlayerId,
  cardId: string,
  zone: DropZone | null,
  attackers: string[],
  lanes: Record<string, number>,
): number | null {
  const reachable = view.legal.lanes[cardId];
  if (!zone || zone.slot === undefined || zone.player === viewer || !reachable?.includes(zone.slot))
    return null;
  return attackers.some((id) => id !== cardId && lanes[id] === zone.slot) ? null : zone.slot;
}
