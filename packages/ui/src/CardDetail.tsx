import { t as msg, useLanguage, localizedCard } from "./i18n";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { stageHeight, stageRoot, stageWidth, toStageRect } from "./stage";
import { factionInfo, setInfo } from "@realms/content";
import type { CardDefinition } from "@realms/contracts";
import type { CardAppearance } from "@realms/renderer/CardStyles";
import { ArtCard, cardClassification, CardFacts, CardLore, Cost } from "./CardPresentation";

type CardDetailText = {
  card: CardDefinition;
  /** Current attack and remaining defense for a card in play. */
  stats?: { attack: number; defense: number };
  /** One line of situational text, such as where the card is and what it can do. */
  state?: ReactNode;
  /** Actions shown below the card text. */
  children?: ReactNode;
};

/**
 * The one way a card is shown in detail: art on the left; type, name, cost, lore, rules and state on the right.
 * Used by the in-match hover and pinned preview and by the hover panel of every card tile; the card reader (apps/web) shows
 * the same words next to a card one can hold. Callers provide only the chrome around it.
 */
export function CardDetail({
  animated = false,
  reduced = false,
  appearance,
  ...text
}: CardDetailText & { animated?: boolean; reduced?: boolean; appearance?: CardAppearance }) {
  useLanguage();
  return (
    <div className="card-detail">
      <ArtCard
        card={text.card}
        animated={animated}
        reduced={reduced}
        className="card-detail-art"
        stats={text.stats}
        detail={false}
        appearance={appearance}
      />
      <CardDetailBody {...text} />
    </div>
  );
}

/** Everything there is to read about a card. */
export function CardDetailBody({ card, stats, state, children }: CardDetailText) {
  useLanguage();
  card = localizedCard(card);
  const factions = card.factions.map((f) => msg(factionInfo[f].name)).join(" / ") || msg("Neutral");
  const set = card.set ? setInfo[card.set] : undefined;
  return (
    <div className="card-detail-body">
      <span className="eyebrow">
        {factions} · {card.legendary ? msg("Legendary ") : ""}
        {cardClassification(card)}
      </span>
      <h2>{card.name}</h2>
      {set && (
        <p className="card-detail-set" title={msg(set.description)}>
          <span aria-hidden="true">{set.symbol}</span>
          <span>{msg(set.name)}</span>
          <small>{set.code}</small>
        </p>
      )}
      <Cost card={card} />
      <CardLore card={card} />
      <CardFacts card={card} stats={stats} />
      {card.timing && (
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
      {state && <p className="card-detail-state">{state}</p>}
      {children}
    </div>
  );
}

/**
 * The detail panel shown while hovering a card anywhere in the app. It sits next to the card through CSS anchor
 * positioning (see card.css) and falls back to a computed position where that is unsupported.
 */
export function CardHoverDetail({
  card,
  rect,
  reduced = false,
  appearance,
}: {
  card: CardDefinition;
  rect: DOMRect;
  reduced?: boolean;
  appearance?: CardAppearance;
}) {
  useLanguage();
  // The rect is in window pixels; the panel is placed in stage pixels.
  const anchor = toStageRect(rect),
    stageW = stageWidth(),
    stageH = stageHeight();
  const width = Math.min(600, stageW - 24);
  const x = Math.max(
    12,
    Math.min(
      stageW - width - 12,
      anchor.right + 14 + width < stageW ? anchor.right + 14 : anchor.left - width - 14,
    ),
  );
  const y = Math.max(12, Math.min(stageH - 340, anchor.top - 40));
  return createPortal(
    <>
      <div
        className="preview-anchor"
        aria-hidden
        style={{ left: anchor.left, top: anchor.top, width: anchor.width, height: anchor.height }}
      />
      <aside
        className="hover-preview"
        role="tooltip"
        aria-label={msg("{v0} preview", { v0: card.name })}
        style={{ ["--px" as string]: `${x}px`, ["--py" as string]: `${y}px`, width }}
      >
        <CardDetail card={card} animated reduced={reduced} appearance={appearance} />
      </aside>
    </>,
    stageRoot(),
  );
}
