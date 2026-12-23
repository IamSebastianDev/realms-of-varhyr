import { ArtCard, CardFacts, CardLore } from "@realms/ui/CardPresentation";
import { maybeRectOf, stageHeight, stageWidth } from "@realms/ui/stage";
import { t as msg } from "@realms/ui/i18n";
import type { CardDefinition } from "@realms/contracts";

const RULES = 272,
  GAP = 12;

/**
 * The hand card under the pointer, grown in its place, with its rules beside it. It leaves the board and the turn button
 * free, and it lets the pointer through, so moving along the hand turns from one card to the next.
 */
export function HandReader({
  card,
  anchor,
  reduced,
}: {
  card: CardDefinition;
  /** Where the card lies in the hand. */
  anchor: { left: number; right: number };
  reduced: boolean;
}) {
  const height = Math.round(Math.min(400, stageHeight() * 0.44)),
    width = Math.round(height * 0.7111),
    button = maybeRectOf(document.querySelector(".primary-action")),
    limit = (button?.left ?? stageWidth()) - GAP,
    centre = (anchor.left + anchor.right) / 2,
    left = Math.max(GAP, Math.min(limit - width, centre - width / 2)),
    right = left + width + GAP;
  return (
    <div className={`hand-reader ${reduced ? "still" : ""}`}>
      <div
        className="hand-reader-card"
        style={{
          left,
          width,
          height,
          ["--from" as string]: ((anchor.right - anchor.left) / width).toFixed(3),
        }}
      >
        <ArtCard card={card} detail={false} animated reduced={reduced} />
      </div>
      <aside
        className="hand-reader-rules"
        role="tooltip"
        aria-label={msg("{v0} preview", { v0: msg(card.name) })}
        style={{
          left: right + RULES <= limit ? right : left - GAP - RULES,
          width: RULES,
          bottom: height + 8,
          maxHeight: height - 16,
        }}
      >
        <CardFacts card={card} />
        {card.timing?.includes("response") && (
          <p className="detail-timing">
            {msg("Play during")}{" "}
            {card.timing
              .map((t) =>
                t === "response"
                  ? msg("a response step (after one of your energy creatures dies)")
                  : msg("your play phase"),
              )
              .join(msg(" or "))}
            .
          </p>
        )}
        <CardLore card={card} />
      </aside>
    </div>
  );
}
