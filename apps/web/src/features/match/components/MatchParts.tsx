import { useLayoutEffect, useRef } from "react";
import { t as msg, useLanguage } from "@realms/ui/i18n";
import type { CardDefinition, PlayerId } from "@realms/contracts";
import { CardBackFace } from "../../card-backs/components/CardBackFace";

/** Small presentational pieces of the match screen: player names, piles and the opponent's hand. */
/** A player name that always stays on one line: the type shrinks until it fits its box. */
export function FitName({ name }: { name: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = "";
      let size = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth + 1 && size > 13) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [name]);
  return <h2 ref={ref}>{name}</h2>;
}
export function LibraryPile({
  count,
  back,
  player,
}: {
  count: number;
  back?: string;
  player: PlayerId;
}) {
  useLanguage();
  return (
    <div
      className={`hud-pile hud-library ${count <= 6 ? "is-low" : ""} ${count ? "" : "is-empty"}`}
      // The pile gets visibly thinner as it is drawn.
      style={{ ["--stack" as string]: `${Math.min(12, Math.ceil(count / 3))}px` }}
      data-library={player}
      title={msg("{v0} cards in library. Drawing the last card loses the game.", { v0: count })}
      aria-label={msg("{v0} cards in library", { v0: count })}
    >
      {count > 0 && <CardBackFace id={back} />}
      <strong>{count}</strong>
    </div>
  );
}
export function DiscardPile({
  count,
  top,
  onOpen,
}: {
  count: number;
  top?: CardDefinition;
  onOpen: () => void;
}) {
  useLanguage();
  return (
    <button
      className={`hud-pile hud-discard ${top ? "" : "is-empty"}`}
      onClick={onOpen}
      title={msg("{v0} {v1} in the discard pile. Click to view.", {
        v0: count,
        v1: count === 1 ? "card" : "cards",
      })}
      aria-label={msg("Open discard pile, {v0} cards", { v0: count })}
    >
      {top && <img src={top.art} alt="" draggable={false} />}
      <strong>{count}</strong>
    </button>
  );
}
/** The opponent's hand, held at the top edge of the screen with its backs to you. */
export function EnemyHand({
  count,
  back,
  player,
}: {
  count: number;
  back?: string;
  player: PlayerId;
}) {
  useLanguage();
  const label = msg("{v0} {v1} in hand", { v0: count, v1: count === 1 ? "card" : "cards" });
  return (
    <div className="enemy-hand" data-hand={player} title={label} aria-label={label}>
      {Array.from({ length: Math.min(count, 10) }, (_, i) => (
        <span key={i} style={{ ["--fan" as string]: i - (Math.min(count, 10) - 1) / 2 }}>
          <CardBackFace id={back} />
        </span>
      ))}
    </div>
  );
}
