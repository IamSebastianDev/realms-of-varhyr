import { maybeRectOf, rectOf, stageRoot, type StageRect } from "@realms/ui/stage";

const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** A picture of a card that can leave its place: the real one may be gone or stay where it is. */
export function copyCard(tile: Element) {
  const node = tile.cloneNode(true) as HTMLElement;
  node.removeAttribute("draggable");
  node.inert = true;
  return { node, from: rectOf(tile) };
}

/** Lays the copy where the card was, in the pixels of the stage. */
export function placeCopy(node: HTMLElement, from: StageRect, layer: HTMLElement, above: boolean) {
  Object.assign(node.style, {
    position: "absolute",
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
    zIndex: above ? "2" : "1",
  });
  layer.append(node);
}

/** The way of a card into a list: up out of its row, over in an arc, and small into its line. */
export function wayTo(from: StageRect, to: StageRect): Keyframe[] {
  const x = to.left + to.width / 2 - from.left - from.width / 2,
    y = to.top + to.height / 2 - from.top - from.height / 2;
  return [
    { transform: "none", opacity: 1 },
    {
      transform: `translate(${x * 0.45}px, ${y * 0.45 - 46}px) rotate(5deg) scale(0.82)`,
      opacity: 1,
      offset: 0.5,
      easing: "cubic-bezier(0.5, 0, 0.8, 0.6)",
    },
    {
      transform: `translate(${x}px, ${y}px) scale(${Math.max(0.08, Math.min(to.height / from.height, 1))})`,
      opacity: 0.2,
    },
  ];
}

/** The line that receives the card lights up as it arrives. */
export const welcome = (goal: Element | null | undefined, delay: number) =>
  goal?.animate(
    [{ filter: "brightness(1)" }, { filter: "brightness(1.9)" }, { filter: "brightness(1)" }],
    { delay, duration: 460 },
  );

/** Sends a copy of a card to the element the selector finds once the page has taken the change in. */
export function flyCard(tile: Element | null | undefined, goal: string) {
  if (!tile || still()) return;
  const { node, from } = copyCard(tile),
    host = tile.closest(".deck-workshop");
  requestAnimationFrame(() => {
    const target = document.querySelector(goal);
    target?.scrollIntoView({ block: "nearest" });
    const to = maybeRectOf(target);
    if (!target || !to) return;
    const layer = document.createElement("div");
    layer.className = "card-flight";
    layer.setAttribute("aria-hidden", "true");
    // Inside its own screen, where the card keeps its measures.
    (host ?? stageRoot()).append(layer);
    placeCopy(node, from, layer, true);
    const run = node.animate(wayTo(from, to), {
      duration: 420,
      easing: "cubic-bezier(0.2, 0.7, 0.4, 1)",
      fill: "both",
    });
    run.onfinish = run.oncancel = () => layer.remove();
    welcome(target, 340);
  });
}
