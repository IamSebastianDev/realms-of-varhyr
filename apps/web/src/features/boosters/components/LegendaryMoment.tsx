import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { CardDefinition } from "@realms/contracts";
import { ArtCard, cardClassification } from "@realms/ui/CardPresentation";
import { localizedCard, t as msg, useLanguage } from "@realms/ui/i18n";
import { rectOf, type StageRect } from "@realms/ui/stage";
import { Edges, Gloss, useHand, useLean } from "../../../components/SolidCard";
import { cardBackArt, defaultCardBack } from "../../card-backs/lib/cardBacks";

const RISE = 780,
  RETURN = 420;

/** The rays behind the card, painted once: as a masked gradient they would be computed again in every frame they turn. */
function paintRays(canvas: HTMLCanvasElement | null) {
  const size = 640,
    half = size / 2,
    ctx = canvas?.getContext("2d");
  if (!canvas || !ctx || canvas.width === size) return;
  canvas.width = canvas.height = size;
  const glow = ctx.createRadialGradient(half, half, 0, half, half, half);
  glow.addColorStop(0, "rgba(255,190,84,.42)");
  glow.addColorStop(0.72, "rgba(255,190,84,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  if (ctx.createConicGradient) {
    const rays = ctx.createConicGradient(0, half, half),
      count = 14;
    for (let i = 0; i < count; i++)
      for (const [at, alpha] of [
        [0.19, 0],
        [0.35, 0.34],
        [0.54, 0],
      ])
        rays.addColorStop((i + at) / count, `rgba(255,200,104,${alpha})`);
    ctx.fillStyle = rays;
    ctx.fillRect(0, 0, size, size);
  }
  // They fade out before the edge.
  const fade = ctx.createRadialGradient(half, half, half * 0.28, half, half, half * 0.96);
  fade.addColorStop(0, "#000");
  fade.addColorStop(1, "transparent");
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, size, size);
}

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
    hold = useHand(leaving ? 0 : 0.55, false, 1.2),
    flat = useLean(leaving || hold ? 0 : 0.7, leaving || !!hold),
    { lean, release } = hold ?? flat,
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
        <canvas className="legend-rays" ref={paintRays} aria-hidden="true" />
        <div className="legend-card" ref={figure}>
          {hold ? (
            <div className="legend-face solid">
              <ArtCard
                card={card}
                detail={false}
                animated={!leaving}
                held={hold.hand}
                back={cardBackArt(defaultCardBack)}
              />
            </div>
          ) : (
            <>
              <span className="card-ground" aria-hidden="true" />
              <div className="card-lean" ref={flat.body}>
                <Edges />
                <div className="legend-face">
                  <ArtCard card={card} detail={false} />
                  <Gloss />
                </div>
              </div>
            </>
          )}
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
          hold?.grab(event);
        }}
        onPointerMove={(event) => {
          const from = press.current;
          if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > 12)
            from.moved = true;
          lean(event);
        }}
        onPointerUp={(event) => {
          if (hold || event.pointerType !== "mouse") release();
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
