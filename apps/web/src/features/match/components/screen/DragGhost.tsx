import { ArtCard } from "@realms/ui/CardPresentation";
import { maybeRectOf } from "@realms/ui/stage";
import { t as msg } from "@realms/ui/i18n";
import type { CardDefinition } from "@realms/contracts";
import { useLayoutEffect, useRef, type RefObject } from "react";

import { useMatch } from "../../MatchContext";
import { FLAT, held } from "../../lib/flight";

const clamp = (n: number, most: number) => Math.max(-most, Math.min(most, n));
type Aim = {
  /** The middle of the slot it would go to, which draws it in. */
  slot: { x: number; y: number } | null;
  /** Over the table a card leans back until it lies parallel to it, and takes the size of the cards there. */
  table: boolean;
  width: number;
  /** 0 keeps it from swinging, for reduced motion. */
  sway: number;
};

/** The dragged card: it hangs from the pointer, swings with its own weight, and leans into the table as it nears it. */
function HeldCard({
  cardId,
  card,
  aim,
  at,
  hint,
  ready,
}: {
  cardId: string;
  card: CardDefinition;
  aim: Aim;
  /** Where the pointer is. */
  at: RefObject<{ x: number; y: number }>;
  hint: string;
  /** Letting go here plays it. */
  ready: boolean;
}) {
  const tag = useRef<HTMLSpanElement>(null),
    root = useRef<HTMLDivElement>(null),
    body = useRef<HTMLDivElement>(null),
    latest = useRef(aim);
  latest.current = aim;
  useLayoutEffect(() => {
    const source = document.getElementById(`hand-${cardId}`),
      box = maybeRectOf(source),
      width = source?.offsetWidth || latest.current.width,
      height = width / 0.7111,
      table = !source;
    root.current!.style.width = `${width}px`;
    root.current!.style.height = `${height}px`;
    // It leaves the hand from where it was, not from under the pointer.
    let x = box ? box.left + box.width / 2 : at.current.x,
      y = box ? box.top + box.height / 2 : at.current.y,
      vx = 0,
      vy = 0,
      lean = table ? FLAT : 0,
      size = 1,
      last = performance.now(),
      frame = 0;
    const swing = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
    held.cardId = cardId;
    const tick = (now: number) => {
      const goal = { ...latest.current, ...at.current };
      tag.current!.style.transform = `translate(${goal.x}px, ${goal.y + goal.width * 0.8}px) translateX(-50%)`;
      let left = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const pull = goal.slot ? 0.55 : 0,
        gx = goal.x + ((goal.slot?.x ?? 0) - goal.x) * pull,
        gy = goal.y - (goal.table ? 14 : 34) + ((goal.slot?.y ?? 0) - goal.y + 14) * pull;
      // Small steps keep the springs steady when a frame takes long.
      while (left > 0) {
        const dt = Math.min(left, 0.008);
        left -= dt;
        vx += ((gx - x) * 520 - vx * 38) * dt;
        vy += ((gy - y) * 520 - vy * 38) * dt;
        x += vx * dt;
        y += vy * dt;
        // It trails behind the hand that carries it, and swings out when that hand stops.
        swing.vx += ((clamp(-vy * 0.024, 26) * goal.sway - swing.x) * 170 - swing.vx * 13) * dt;
        swing.vy += ((clamp(vx * 0.026, 30) * goal.sway - swing.y) * 170 - swing.vy * 13) * dt;
        swing.vz += ((clamp(vx * 0.008, 10) * goal.sway - swing.z) * 120 - swing.vz * 9) * dt;
        swing.x += swing.vx * dt;
        swing.y += swing.vy * dt;
        swing.z += swing.vz * dt;
        const ease = 1 - Math.exp(-11 * dt);
        lean += ((goal.table ? FLAT : 0) - lean) * ease;
        size += ((goal.table ? (goal.width * 1.1) / width : 1.04) - size) * ease;
      }
      const rx = lean + swing.x;
      root.current!.style.transform = `translate(${x - width / 2}px, ${y - height / 2}px)`;
      body.current!.style.transform = `perspective(1100px) scale(${size}) rotateX(${rx}deg) rotateY(${swing.y}deg) rotate(${swing.z}deg)`;
      held.at = { x, y, width: width * size, rx, ry: swing.y, rz: swing.z };
      frame = requestAnimationFrame(tick);
    };
    tick(last);
    return () => cancelAnimationFrame(frame);
  }, [cardId, at]);
  return (
    <>
      <div ref={root} className="drag-ghost">
        <div ref={body} className="drag-body">
          <ArtCard detail={false} card={card} className="drag-card" />
        </div>
      </div>
      <span ref={tag} className={`drag-hint ${ready ? "valid" : ""}`}>
        {hint}
      </span>
    </>
  );
}

export function DragGhost() {
  const {
    boardRef,
    drag,
    dragAt,
    dragDef,
    draggingAttacker,
    dropLane,
    dropPlay,
    dropZone,
    needsDropTarget,
    overTable,
    reduced,
    slotLayout,
    view,
    viewer,
  } = useMatch();
  if (!drag || !dragDef) return null;
  const board = maybeRectOf(boardRef.current),
    over = slotLayout.find((s) => s.player === dropZone?.player && s.slot === dropZone.slot),
    width = slotLayout.find((s) => s.player === viewer)?.width ?? 150;
  const hint = draggingAttacker
    ? dropLane !== null
      ? msg("Release to attack this lane")
      : msg("Choose a highlighted lane")
    : dropPlay
      ? dropPlay.consume
        ? view.legal.playable.find((a) => a.cardId === drag.cardId)?.returns
          ? msg("Release to return")
          : msg("Release to Consume")
        : dropPlay.target || dragDef.type === "spell"
          ? needsDropTarget
            ? msg("Release to choose a target")
            : msg("Release to cast")
          : msg("Release to deploy")
      : view.legal.playable.some((a) => a.cardId === drag.cardId)
        ? msg("Choose a highlighted slot or target")
        : msg("Needs energy or legal timing");
  return (
    <>
      <HeldCard
        key={drag.cardId}
        cardId={drag.cardId}
        card={dragDef}
        at={dragAt}
        hint={hint}
        ready={!!dropPlay || dropLane !== null}
        aim={{
          slot:
            board && over && (dropPlay || dropLane !== null)
              ? {
                  x: board.left + over.x + over.width / 2,
                  y: board.top + over.y + over.height / 2,
                }
              : null,
          table: draggingAttacker || overTable(drag.y),
          width,
          sway: reduced ? 0 : 1,
        }}
      />
    </>
  );
}
