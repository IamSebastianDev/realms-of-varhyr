import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { CardDefinition } from "@realms/contracts";
import { ArtCard, cardClassification } from "@realms/ui/CardPresentation";
import { localizedCard, t as msg, useLanguage } from "@realms/ui/i18n";
import { rectOf, type StageRect } from "@realms/ui/stage";
import { Edges, Gloss, useLean } from "../../../components/SolidCard";

const RISE = 780,
  RETURN = 420;

/** A legendary has turned over: it rises from its place to stand alone for as long as the player wants to look at it, then goes back. */
export function LegendaryMoment({
  card,
  from,
  close,
}: {
  card: CardDefinition;
  /** Where the card lies among the others. */
  from: StageRect;
  close: () => void;
}) {
  useLanguage();
  const told = localizedCard(card),
    figure = useRef<HTMLDivElement>(null),
    hit = useRef<HTMLButtonElement>(null),
    [leaving, setLeaving] = useState(false),
    { body, lean, release } = useLean(leaving ? 0 : 0.7, leaving),
    /** Where the finger went down: moving it turns the card, only a tap ends the moment. */
    press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const away = () => {
    const to = rectOf(figure.current!),
      dx = from.left + from.width / 2 - (to.left + to.width / 2),
      dy = from.top + from.height / 2 - (to.top + to.height / 2);
    return `translate(${dx}px, ${dy}px) scale(${from.width / to.width})`;
  };
  useLayoutEffect(() => {
    const flight = figure.current!.animate([{ transform: away() }, { transform: "none" }], {
      duration: RISE,
      easing: "cubic-bezier(0.16, 0.86, 0.24, 1)",
    });
    hit.current?.focus({ preventScroll: true });
    return () => flight.cancel();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!leaving) return;
    figure.current!.animate([{ transform: "none" }, { transform: away() }], {
      duration: RETURN,
      easing: "cubic-bezier(0.5, 0, 0.2, 1)",
      fill: "forwards",
    });
    const timer = window.setTimeout(close, RETURN);
    return () => window.clearTimeout(timer);
  }, [leaving]); // eslint-disable-line react-hooks/exhaustive-deps
  // Escape ends the moment, not the whole opening behind it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setLeaving(true);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  return (
    <div className={`legend ${leaving ? "leaving" : ""}`}>
      <div className="legend-air" aria-hidden="true">
        {Array.from({ length: 18 }, (_, i) => (
          <i
            key={i}
            style={
              {
                "--x": `${(i * 29 + 7) % 100}%`,
                "--d": `${5 + (i % 5) * 1.1}s`,
                "--l": `${-(i * 0.9)}s`,
                "--s": 0.6 + (i % 4) * 0.35,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="legend-figure">
        <span className="legend-rays" aria-hidden="true" />
        <div className="legend-card" ref={figure}>
          <span className="card-ground" aria-hidden="true" />
          <div className="card-lean" ref={body}>
            <Edges />
            <div className="legend-face">
              <ArtCard card={card} detail={false} />
              <Gloss />
            </div>
          </div>
        </div>
      </div>
      <div className="legend-words" role="status">
        <small>{msg("Legendary")}</small>
        <h3>{told.name}</h3>
        <p>{cardClassification(card)}</p>
        {told.lore?.trim() && <blockquote>{told.lore}</blockquote>}
      </div>
      <button
        ref={hit}
        className="legend-hit"
        aria-label={msg("Continue")}
        onPointerDown={(event) => {
          press.current = { x: event.clientX, y: event.clientY, moved: false };
        }}
        onPointerMove={(event) => {
          const from = press.current;
          if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > 12)
            from.moved = true;
          lean(event);
        }}
        onPointerUp={(event) => {
          if (event.pointerType !== "mouse") release();
        }}
        onPointerCancel={release}
        onPointerLeave={release}
        onClick={() => {
          const turned = press.current?.moved;
          press.current = null;
          if (!turned) setLeaving(true);
        }}
      />
    </div>
  );
}
