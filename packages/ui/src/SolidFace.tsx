import { useLayoutEffect, useMemo, useRef } from "react";
import type { CardDefinition } from "@realms/contracts";
import type { CardAppearance } from "@realms/renderer/CardStyles";
import type { CardHandle, Face, Pose } from "@realms/renderer/card/engine";
import type { Engine } from "@realms/renderer/card/ready";
import { smallArt } from "@realms/renderer/smallArt";
import { t as msg, useLanguage } from "./i18n";
import { paintFace } from "./paintFace";

/** What the card renderer has to know to draw a card. */
export function faceOf(
  card: CardDefinition,
  line: string,
  appearance: CardAppearance,
  stats?: { attack: number; defense: number },
): Face {
  const words = { name: card.name, line, or: msg("or") };
  return {
    key: [
      card.id,
      card.revision,
      words.name,
      line,
      words.or,
      appearance,
      stats ? `${stats.attack}/${stats.defense}` : "",
    ].join("|"),
    art: card.art,
    small: smallArt(card.art),
    film: card.animation,
    finish: appearance === "original" ? null : appearance,
    gilt: !!card.legendary,
    paint: (ink, relief, width) => paintFace(ink, relief, width, card, words, stats),
  };
}

/** The solid card in the box of its parent. The parent stays what is clicked, dragged and read aloud. */
export function SolidFace({
  engine,
  card,
  line,
  appearance,
  stats,
  still,
  live,
  attended,
  hand,
  back,
}: {
  engine: Engine;
  card: CardDefinition;
  line: string;
  appearance: CardAppearance;
  stats?: { attack: number; defense: number };
  still: boolean;
  live: boolean;
  attended: boolean;
  hand?: { current: Pose };
  back?: string;
}) {
  const language = useLanguage(),
    host = useRef<HTMLSpanElement>(null),
    shown = useRef<CardHandle | null>(null),
    attack = stats?.attack,
    defense = stats?.defense,
    options = useMemo(
      () => ({
        face: faceOf(
          card,
          line,
          appearance,
          attack === undefined ? undefined : { attack, defense: defense! },
        ),
        still,
        live,
        hand,
        back,
      }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [card, line, appearance, attack, defense, still, live, hand, back, language],
    ),
    latest = useRef(options);
  latest.current = options;
  // Before the page is painted: a card that has just been somewhere else is there at once.
  useLayoutEffect(() => {
    const handle = engine.showCard(host.current!, latest.current);
    shown.current = handle;
    return () => {
      handle.end();
      shown.current = null;
    };
  }, [engine]);
  useLayoutEffect(() => shown.current?.update(options), [options]);
  useLayoutEffect(() => shown.current?.attend(attended && !still), [attended, still]);
  return <span ref={host} className="solid-face" />;
}
