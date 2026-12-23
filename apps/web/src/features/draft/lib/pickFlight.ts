import type { StageRect } from "@realms/ui/stage";
import { copyCard, placeCopy, wayTo } from "../../../lib/cardFlight";

/**
 * What one sees when a card is taken: it flies to its place among the picks while the rest of the pack is handed on.
 * The cards on the table are gone from the page by then, so copies of them make the way.
 */
export type Flight = { copies: { node: HTMLElement; from: StageRect; taken: boolean }[] };

export function liftPack(tiles: Iterable<Element>, taken: number): Flight {
  return {
    copies: [...tiles].map((tile, index) => ({ ...copyCard(tile), taken: index === taken })),
  };
}

export function flyPack(flight: Flight, layer: HTMLElement, to: StageRect | undefined) {
  for (const { node, from, taken } of flight.copies) {
    placeCopy(node, from, layer, taken);
    const steps: Keyframe[] =
      taken && to
        ? wayTo(from, to)
        : [
            { transform: "none", opacity: 1 },
            { transform: "translate(180px, -10px) rotate(4deg) scale(0.94)", opacity: 0 },
          ];
    const run = node.animate(steps, {
      duration: taken ? 460 : 260,
      easing: taken ? "cubic-bezier(0.2, 0.7, 0.4, 1)" : "cubic-bezier(0.5, 0, 0.9, 0.6)",
      fill: "both",
    });
    run.onfinish = run.oncancel = () => node.remove();
  }
}
