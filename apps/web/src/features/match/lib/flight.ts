import { maybeRectOf } from "@realms/ui/stage";
import type { PlayerId } from "@realms/contracts";

/** A card held or flying over the table: its middle and width in stage pixels, its lean in degrees as the page draws it. */
export type Held = { x: number; y: number; width: number; rx: number; ry: number; rz: number };
/** Leaning back this far, a card on the page lies flat on the battlefield, which is seen from 58 degrees above. */
export const FLAT = 32;

/** The card in the player's fingers right now; it keeps its last place for a moment after they let go. */
export const held: { cardId: string | null; at: Held | null } = { cardId: null, at: null };

const RELEASE_LASTS = 1200;
let release: { cardId: string; at: Held; when: number } | null = null;
let hand = new Map<string, Held>();

/** The player let go of a card to play it: it flies on from there. */
export function letGo(cardId: string): Held | null {
  const at = held.cardId === cardId ? held.at : null;
  release = at && { cardId, at, when: performance.now() };
  return at;
}
/** Remember where the cards of the hand are, so one can still set off from there once it has left. */
export function rememberHand(ids: string[]) {
  const next = new Map<string, Held>();
  for (const id of ids) {
    const element = document.getElementById(`hand-${id}`),
      box = maybeRectOf(element);
    if (element && box)
      next.set(id, {
        x: box.left + box.width / 2,
        y: box.top + box.height / 2,
        width: element.offsetWidth,
        rx: 0,
        ry: 0,
        rz: 0,
      });
  }
  hand = next;
}
/** Where a card that is being played sets off: the fingers, its place in the hand, or the opponent's hand, face down. */
export function setsOffFrom(
  cardId: string,
  player: PlayerId,
  viewer: PlayerId,
): { at: Held; hidden: boolean } | null {
  if (player !== viewer) {
    const box = maybeRectOf(document.querySelector(`[data-hand="${player}"]`));
    return box
      ? {
          at: { x: box.left + box.width / 2, y: box.top, width: 62, rx: 0, ry: 0, rz: 0 },
          hidden: true,
        }
      : null;
  }
  const fresh =
      release && release.cardId === cardId && performance.now() - release.when < RELEASE_LASTS
        ? release.at
        : undefined,
    at = fresh ?? hand.get(cardId);
  return at ? { at, hidden: false } : null;
}

/** A card that was let go where it cannot be played glides back into the hand. */
export function flyBack(cardId: string, from: Held | null) {
  if (!from) return;
  requestAnimationFrame(() => {
    const element = document.getElementById(`hand-${cardId}`),
      box = maybeRectOf(element);
    if (!element || !box) return;
    const dx = from.x - box.left - box.width / 2,
      dy = from.y - box.top - box.height / 2,
      size = from.width / (element.offsetWidth || from.width);
    element.animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px) perspective(900px) rotateX(${from.rx}deg) rotateY(${from.ry}deg) rotate(${from.rz}deg) scale(${size})`,
          zIndex: 20,
        },
        { transform: "translate(0px, 0px)", zIndex: 20 },
      ],
      { duration: 340, easing: "cubic-bezier(0.2, 0.85, 0.3, 1.08)" },
    );
  });
}
