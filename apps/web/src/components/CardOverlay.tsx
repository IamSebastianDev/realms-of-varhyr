import { useEffect, useRef, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { CardDefinition } from "@realms/contracts";
import type { CardAppearance } from "@realms/renderer/CardStyles";
import { CardPanel } from "@realms/ui/CardDetail";
import { ArtCard } from "@realms/ui/CardPresentation";
import { localizedCard, t as msg, useLanguage } from "@realms/ui/i18n";
import { cardBackArt } from "../features/card-backs/lib/cardBacks";
import { useCardBack } from "../features/card-backs/stores/cardBackStore";
import { Edges, Gloss, useHand, useLean } from "./SolidCard";
import "./card-overlay.css";

const REACH = { x: 15, y: 24 };

/**
 * A card that was opened: the same large card and words that show under the pointer, in the middle of the screen.
 * Here the card can be leaned to the light, and `actions` lie below the words.
 */
export function CardOverlay({
  card,
  reduced,
  appearance,
  close,
  previous,
  next,
  actions,
  dialogRef,
  onKeyDown,
}: {
  card: CardDefinition;
  reduced: boolean;
  appearance?: CardAppearance;
  close: () => void;
  /** The neighbours of this card where it was opened, if there are any. */
  previous?: () => void;
  next?: () => void;
  actions?: ReactNode;
  dialogRef?: Ref<HTMLElement>;
  onKeyDown?: (event: KeyboardEvent) => void;
}) {
  useLanguage();
  const arrows = useRef<(event: globalThis.KeyboardEvent) => void>(() => {});
  arrows.current = (event) => {
    if (event.key === "ArrowLeft") previous?.();
    if (event.key === "ArrowRight") next?.();
  };
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => arrows.current(event);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <section
      ref={dialogRef}
      className="card-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={msg("{v0} details", { v0: localizedCard(card).name })}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      onKeyDown={onKeyDown}
    >
      <CardPanel
        card={card}
        reduced={reduced}
        close={close}
        figure={<HeldCard key={card.id} card={card} reduced={reduced} appearance={appearance} />}
      >
        {actions}
      </CardPanel>
      {(previous || next) && (
        <nav className="card-overlay-steps" aria-label={msg("Browse cards")}>
          <button disabled={!previous} aria-label={msg("Previous card")} onClick={previous}>
            <ChevronLeft size={26} />
          </button>
          <button disabled={!next} aria-label={msg("Next card")} onClick={next}>
            <ChevronRight size={26} />
          </button>
        </nav>
      )}
    </section>
  );
}

type Held = { card: CardDefinition; reduced: boolean; appearance?: CardAppearance };
/** The card itself, solid: it leans with the pointer, and whoever drags it turns it over and sees its sleeve. */
function HeldCard({ card, reduced, appearance }: Held) {
  const hold = useHand(0.2, reduced, 1.15),
    sleeve = cardBackArt(useCardBack(undefined));
  if (!hold) return <LeaningCard card={card} reduced={reduced} appearance={appearance} />;
  return (
    <div
      className="held-card"
      onPointerDown={hold.grab}
      onPointerMove={hold.lean}
      onPointerUp={hold.release}
      onPointerCancel={hold.release}
      onPointerLeave={hold.release}
    >
      <ArtCard
        card={card}
        animated
        reduced={reduced}
        detail={false}
        appearance={appearance}
        held={hold.hand}
        back={sleeve}
      />
    </div>
  );
}
/** The same where the page draws the cards. */
function LeaningCard({ card, reduced, appearance }: Held) {
  const { body, lean, release, leaning } = useLean(reduced ? 0 : 0.34, reduced, {
    reach: REACH,
    layers: true,
  });
  return (
    <div
      className="held-card"
      onPointerDown={lean}
      onPointerMove={lean}
      onPointerUp={(event) => {
        if (event.pointerType !== "mouse") release();
      }}
      onPointerCancel={release}
      onPointerLeave={release}
    >
      <div className="card-lean" ref={body}>
        <Edges />
        <div className="held-card-face">
          <ArtCard
            card={card}
            animated
            reduced={reduced}
            detail={false}
            appearance={appearance}
            held={leaning}
          />
          <Gloss />
        </div>
      </div>
    </div>
  );
}
