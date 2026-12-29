import { t as msg, useLanguage, localizedCard } from "./i18n";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import {
  stageHeight,
  stageRoot,
  stageSafe,
  stageWidth,
  toStageRect,
  toStageX,
  toStageY,
} from "./stage";
import { factionInfo, setInfo } from "@realms/content";
import type { CardDefinition } from "@realms/contracts";
import type { CardAppearance } from "@realms/renderer/CardStyles";
import { ArtCard, cardClassification, CardFacts, CardLore, Cost } from "./CardPresentation";
import "./card-panel.css";

type CardDetailProps = {
  card: CardDefinition;
  /** Current attack and remaining defense for a card in play. */
  stats?: { attack: number; defense: number };
  /** One line of situational text, such as where the card is and what it can do. */
  state?: ReactNode;
  /** Actions shown below the card text. */
  children?: ReactNode;
};

/** What a card says and does. Its name, cost and picture are on the card itself, which always lies beside these words. */
function CardWords({ card, stats, state, children }: CardDetailProps) {
  useLanguage();
  const told = localizedCard(card),
    factions = told.factions.map((f) => msg(factionInfo[f].name)).join(" / ") || msg("Neutral"),
    set = told.set ? setInfo[told.set] : undefined;
  return (
    <div className="card-words-body">
      <header>
        <h2>{told.name}</h2>
        <Cost card={told} />
      </header>
      <span className="eyebrow">
        {factions} · {told.legendary ? msg("Legendary ") : ""}
        {cardClassification(told)}
      </span>
      <CardFacts card={told} stats={stats} />
      {told.timing && (
        <p className="detail-timing">
          {msg("Play during")}{" "}
          {told.timing
            .map((t) =>
              t === "response"
                ? msg("a response step (after one of your energy creatures dies)")
                : msg("your play phase"),
            )
            .join(msg(" or "))}
          .
        </p>
      )}
      <CardLore card={told} />
      {set && (
        <p className="card-words-set" title={msg(set.description)}>
          <span aria-hidden="true">{set.symbol}</span>
          <span>{msg(set.name)}</span>
          <small>{set.code}</small>
        </p>
      )}
      {state && <p className="card-words-state">{state}</p>}
      {children && <div className="card-words-actions">{children}</div>}
    </div>
  );
}

/** Where the card lies that is explained, in stage pixels. */
export type CardAnchor = { left: number; top: number; right: number; bottom: number };

/** Sizes in stage pixels: the grown card, the words beside it, and the room around both. */
const CARD = 340,
  WORDS = 340,
  WORDS_MIN = 250,
  GAP = 12,
  EDGE = 12,
  RATIO = 720 / 512;

/** The card grows over the place it lies in, kept on the screen, and the words stand on the side with room for them. */
function layout(anchor: CardAnchor) {
  const safe = stageSafe(),
    left = Math.max(EDGE, safe.left),
    right = stageWidth() - Math.max(EDGE, safe.right),
    top = Math.max(EDGE, safe.top),
    bottom = stageHeight() - Math.max(EDGE, safe.bottom),
    width = Math.min(CARD, (bottom - top) / RATIO, right - left - GAP - WORDS_MIN),
    height = width * RATIO,
    clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value)),
    /** A line of a list is no card that could grow: the card comes out beside it. */
    line = anchor.right - anchor.left > anchor.bottom - anchor.top,
    fromLeft = line && anchor.left - left > right - anchor.right;
  let x = clamp(
    !line
      ? (anchor.left + anchor.right - width) / 2
      : fromLeft
        ? anchor.left - GAP - width
        : anchor.right + GAP,
    left,
    right - width,
  );
  const y = clamp((anchor.top + anchor.bottom - height) / 2, top, bottom - height),
    roomRight = right - x - width - GAP,
    roomLeft = x - GAP - left,
    onRight = line ? !fromLeft : roomRight >= WORDS || roomRight >= roomLeft,
    short = WORDS_MIN - (onRight ? roomRight : roomLeft);
  if (short > 0) x += onRight ? -short : short;
  const words = Math.min(WORDS, Math.max(WORDS_MIN, onRight ? roomRight : roomLeft));
  return {
    x,
    y,
    width,
    words,
    wordsX: onRight ? x + width + GAP : x - GAP - words,
    onRight,
    top,
    bottom,
    from: line
      ? undefined
      : {
          x: (anchor.left + anchor.right) / 2 - (x + width / 2),
          y: (anchor.top + anchor.bottom) / 2 - (y + height / 2),
          scale: (anchor.right - anchor.left) / width,
        },
  };
}

/** React passes events of a portal on to the card that opened it; a press on the words is not one on that card. */
const keep = (event: SyntheticEvent) => event.stopPropagation(),
  KEPT = { onPointerDown: keep, onPointerUp: keep, onClick: keep, onDoubleClick: keep };

/** The colour of a card's faction, for the light on its words. */
const glowOf = (card: CardDefinition) => {
  const faction = card.factions.find((f) => f !== "neutral");
  return (faction && factionInfo[faction]?.color) ?? "var(--gilt)";
};

/**
 * The one way a card is explained, everywhere in the game: the card itself, large, and its words beside it. Under the pointer
 * it grows out of the place it lies in (`anchor`); where a card is opened (CardOverlay in apps/web) it stands in the middle
 * of the screen. A pinned one stays until it is closed.
 */
export function CardPanel({
  anchor,
  close,
  figure,
  reduced = false,
  leaving = false,
  appearance,
  ...words
}: CardDetailProps & {
  /** Without it the panel is placed by what is around it. */
  anchor?: CardAnchor;
  /** Given where it stays until it is closed: by its button, or by a press anywhere else. */
  close?: (event: { timeStamp: number }) => void;
  /** Stands in for the card where it can be held and turned to the light. */
  figure?: ReactNode;
  reduced?: boolean;
  /** On its way back to its place. */
  leaving?: boolean;
  appearance?: CardAppearance;
}) {
  useLanguage();
  const at = anchor && layout(anchor),
    text = useRef<HTMLDivElement>(null),
    big = useRef<HTMLDivElement>(null);
  // Long words that begin beside a low card would run off the screen: they move up as far as they have to.
  useLayoutEffect(() => {
    const element = text.current;
    if (!at || !element) return;
    element.style.top = `${Math.max(at.top, Math.min(at.y, at.bottom - element.offsetHeight))}px`;
  });
  useDismiss(anchor && close, anchor, big, text);
  return (
    <aside
      className={`card-panel ${at ? "floating" : ""} ${reduced ? "still" : ""} ${leaving ? "leaving" : ""}`}
      role={at ? (close ? "dialog" : "tooltip") : undefined}
      aria-label={at ? msg("{v0} preview", { v0: localizedCard(words.card).name }) : undefined}
      data-words={at && !at.onRight ? "left" : "right"}
      style={{ "--glow": glowOf(words.card) } as CSSProperties}
    >
      <div
        ref={big}
        className={`card-panel-figure ${at?.from ? "grows" : ""}`}
        style={
          at &&
          ({
            left: at.x,
            top: at.y,
            width: at.width,
            "--from-x": `${at.from?.x ?? 0}px`,
            "--from-y": `${at.from?.y ?? 0}px`,
            "--from-scale": at.from?.scale ?? 1,
          } as CSSProperties)
        }
      >
        {figure ?? (
          <ArtCard
            card={words.card}
            animated={!leaving}
            reduced={reduced}
            stats={words.stats}
            detail={false}
            appearance={appearance}
          />
        )}
      </div>
      <div
        ref={text}
        className={`card-words ${close ? "closable" : ""}`}
        {...(at && close && KEPT)}
        style={at && { left: at.wordsX, width: at.words, maxHeight: at.bottom - at.top }}
      >
        {close && (
          <button
            className="card-panel-close"
            aria-label={msg("Close card details")}
            onClick={close}
            autoFocus={!at}
          >
            <X size={18} />
          </button>
        )}
        <CardWords {...words} />
      </div>
    </aside>
  );
}

/**
 * Closes on a press anywhere but on the words. The grown card lies over its neighbours: a press on it only closes it and does
 * not reach what is hidden below, except where the card itself lies, which can still be dragged, or pressed twice.
 */
function useDismiss(
  close: ((event: { timeStamp: number }) => void) | undefined,
  anchor: CardAnchor | undefined,
  big: { current: HTMLDivElement | null },
  text: { current: HTMLDivElement | null },
) {
  const latest = useRef({ close, anchor });
  latest.current = { close, anchor };
  const active = !!close;
  useEffect(() => {
    if (!active) return;
    const inside = (r: CardAnchor, x: number, y: number) =>
      x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    const press = (event: PointerEvent) => {
      if (event.button === 2 || text.current?.contains(event.target as Node)) return;
      const { close, anchor } = latest.current,
        onCard =
          big.current && inside(big.current.getBoundingClientRect(), event.clientX, event.clientY),
        onPlace = anchor && inside(anchor, toStageX(event.clientX), toStageY(event.clientY));
      if (onCard && !onPlace) swallow(event);
      close?.(event);
    };
    window.addEventListener("pointerdown", press, true);
    return () => window.removeEventListener("pointerdown", press, true);
  }, [active, big, text]);
}

/** Keeps a press, and the touch and click that belong to it, from what lies below. */
function swallow(event: PointerEvent) {
  const types = ["touchstart", "mousedown", "click"] as const,
    stop = (e: Event) => {
      e.stopImmediatePropagation();
      if (e.cancelable) e.preventDefault();
    },
    done = () => {
      for (const type of types) window.removeEventListener(type, stop, true);
      window.removeEventListener("pointerdown", done, true);
      window.clearTimeout(timer);
    },
    timer = window.setTimeout(done, 600);
  event.stopImmediatePropagation();
  for (const type of types) window.addEventListener(type, stop, { capture: true, passive: false });
  // The next press is a new one.
  window.setTimeout(() => window.addEventListener("pointerdown", done, true));
}

/** The panel for a card under the pointer. */
export function CardHoverDetail({
  rect,
  ...detail
}: {
  card: CardDefinition;
  /** Where the card is, in window pixels. */
  rect: DOMRect;
  reduced?: boolean;
  leaving?: boolean;
  appearance?: CardAppearance;
  state?: ReactNode;
  close?: (event: { timeStamp: number }) => void;
}) {
  return createPortal(<CardPanel anchor={toStageRect(rect)} {...detail} />, stageRoot());
}
