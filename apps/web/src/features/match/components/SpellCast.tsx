import { t as msg, useLanguage } from "@realms/ui/i18n";
import type { CSSProperties } from "react";
import type { CardDefinition } from "@realms/contracts";
import { ArtCard, cardAbilityDescriptions } from "@realms/ui/CardPresentation";
import { elementColor, SPELL_LEAVES, type Element } from "../lib/fx/elements";
import type { Point } from "../lib/fx/field";

export type SpellFx = {
  id: string;
  card: CardDefinition;
  caster: "mine" | "theirs";
  element: Element;
  /** Seconds the card is held up before the spell goes off. */
  delay: number;
  /** Where the card comes from, where it is shown, and what it strikes. */
  start?: Point;
  from: Point;
  to: Point[];
};

/**
 * The card of a spell, held up for a moment until the spell itself leaves it (lib/fx/spells paints that part).
 * Presentation only: the engine has already resolved the spell, which would otherwise vanish into the discard pile.
 */
export function SpellCast({ casts }: { casts: SpellFx[] }) {
  useLanguage();
  return (
    <div className="spell-casts" aria-hidden="true">
      {casts.map(({ id, card, caster, element, delay, start, from }) => (
        <div
          key={id}
          className={`spell-reveal ${caster}`}
          style={
            {
              left: from.x,
              top: from.y,
              "--spell-color": elementColor[element],
              "--spell-time": `${delay + SPELL_LEAVES + 0.12}s`,
              "--from-x": `${start ? start.x - from.x : 0}px`,
              "--from-y": `${start ? start.y - from.y : 60}px`,
            } as CSSProperties
          }
        >
          <ArtCard detail={false} card={card} reduced />
          <span className="spell-caption">
            {caster === "mine" ? msg("You cast") : msg("Opponent casts")}
            <b>{msg(card.name)}</b>
            {caster === "theirs" && (
              <small>
                {cardAbilityDescriptions(card)
                  .map((ability) => ability.description)
                  .join(" ")}
              </small>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}
