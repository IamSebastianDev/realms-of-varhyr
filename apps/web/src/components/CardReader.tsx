import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { CardDefinition } from "@realms/contracts";
import { factionInfo } from "@realms/content";
import type { CardAppearance } from "@realms/renderer/CardStyles";
import { CardDetailBody } from "@realms/ui/CardDetail";
import { ArtCard } from "@realms/ui/CardPresentation";
import { localizedCard, t as msg, useLanguage } from "@realms/ui/i18n";
import { rectOf, toStageRect, type StageRect } from "@realms/ui/stage";
import { CardBackFace } from "../features/card-backs/components/CardBackFace";
import { useCardBack } from "../features/card-backs/stores/cardBackStore";
import { Edges, Gloss, useLean } from "./SolidCard";
import "./card-reader.css";

/** Turning the card over; the faces are swapped half way (see SolidCard). */
const TURN = 620,
  REACH = { x: 15, y: 24 };

/** Where the last press landed on a card: the reader lifts the card up from there. */
let pressed: { rect: StageRect; at: number } | null = null;
if (typeof document !== "undefined")
  document.addEventListener(
    "pointerdown",
    (event) => {
      const card = (event.target as Element | null)?.closest?.(".art-card");
      pressed = card
        ? { rect: toStageRect(card.getBoundingClientRect()), at: event.timeStamp }
        : null;
    },
    true,
  );

/**
 * Reading a card: it is lifted out of its place, large and solid, on a dark stage lit by its own picture. It leans with the
 * pointer or a finger, a tap turns it over. Everything about it stands beside it; `actions` lie below the words.
 */
export function CardReader({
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
  const name = localizedCard(card).name,
    faction = card.factions.find((f) => f !== "neutral"),
    /** From which side the card on show came in: 0 when the reader was opened with it. */
    side = useRef(0),
    step = (go: (() => void) | undefined, from: number) => {
      side.current = from;
      go?.();
    };
  const arrows = useRef<(event: globalThis.KeyboardEvent) => void>(() => {});
  arrows.current = (event) => {
    if (event.key === "ArrowLeft") step(previous, -1);
    if (event.key === "ArrowRight") step(next, 1);
  };
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => arrows.current(event);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <section
      ref={dialogRef}
      className="reader"
      role="dialog"
      aria-modal="true"
      aria-label={msg("{v0} details", { v0: name })}
      style={
        {
          "--glow": (faction && factionInfo[faction]?.color) ?? "var(--gilt)",
        } as CSSProperties
      }
      onClick={close}
      onKeyDown={onKeyDown}
    >
      <div className="reader-world" aria-hidden="true" key={card.art}>
        <img src={card.art} alt="" />
      </div>
      <Figure
        key={card.id}
        card={card}
        reduced={reduced}
        appearance={appearance}
        side={side.current}
      />
      <div
        className="reader-words card-words"
        key={`${card.id}-words`}
        onClick={(event) => event.stopPropagation()}
      >
        <CardDetailBody card={card} />
        {actions && <div className="reader-actions">{actions}</div>}
      </div>
      {(previous || next) && (
        <nav className="reader-steps" aria-label={msg("Browse cards")}>
          <button
            disabled={!previous}
            aria-label={msg("Previous card")}
            onClick={(event) => {
              event.stopPropagation();
              step(previous, -1);
            }}
          >
            <ChevronLeft size={26} />
          </button>
          <button
            disabled={!next}
            aria-label={msg("Next card")}
            onClick={(event) => {
              event.stopPropagation();
              step(next, 1);
            }}
          >
            <ChevronRight size={26} />
          </button>
        </nav>
      )}
      <button
        className="reader-close"
        aria-label={msg("Close card details")}
        onClick={close}
        autoFocus
      >
        <X size={20} />
      </button>
    </section>
  );
}

function Figure({
  card,
  reduced,
  appearance,
  side,
}: {
  card: CardDefinition;
  reduced: boolean;
  appearance?: CardAppearance;
  side: number;
}) {
  const figure = useRef<HTMLDivElement>(null),
    { body, lean, release, leaning } = useLean(reduced ? 0 : 0.34, reduced, {
      reach: REACH,
      layers: true,
    }),
    [turned, setTurned] = useState(false),
    /** Which face is drawn: it follows `turned` when the card is seen from its edge. */
    [face, setFace] = useState<"front" | "back">("front"),
    back = useCardBack(undefined),
    press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  useLayoutEffect(() => {
    if (reduced) return;
    const to = rectOf(figure.current!),
      from = !side && pressed && performance.now() - pressed.at < 1200 ? pressed.rect : null;
    const start = side
      ? `translateX(${side * 90}px) rotateY(${side * 38}deg)`
      : from?.width
        ? `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${from.width / to.width})`
        : "translateY(40px) scale(0.86)";
    const flight = figure.current!.animate(
      [
        { transform: start, opacity: from ? 1 : 0 },
        { opacity: 1, offset: 0.4 },
        { transform: "none", opacity: 1 },
      ],
      { duration: side ? 340 : 460, easing: "cubic-bezier(0.18, 0.84, 0.26, 1)" },
    );
    return () => flight.cancel();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const timer = window.setTimeout(
      () => setFace(turned ? "back" : "front"),
      reduced ? 0 : TURN / 2,
    );
    return () => window.clearTimeout(timer);
  }, [turned, reduced]);
  return (
    <div className="reader-figure">
      <div
        ref={figure}
        className="reader-card"
        data-turned={turned}
        data-face={face}
        onPointerDown={(event) => {
          press.current = { x: event.clientX, y: event.clientY, moved: false };
          lean(event);
        }}
        onPointerMove={(event) => {
          const from = press.current;
          if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > 10)
            from.moved = true;
          lean(event);
        }}
        onPointerUp={(event) => {
          if (event.pointerType !== "mouse") release();
        }}
        onPointerCancel={release}
        onPointerLeave={release}
        onClick={(event) => {
          event.stopPropagation();
          const moved = press.current?.moved;
          press.current = null;
          if (!moved) setTurned(!turned);
        }}
      >
        <span className="card-ground" aria-hidden="true" />
        <div className="card-lean" ref={body}>
          <div className="reader-turn">
            <Edges />
            <div className="reader-face front">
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
            <div className="reader-face back" aria-hidden="true">
              <CardBackFace id={back} />
              <Gloss />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
