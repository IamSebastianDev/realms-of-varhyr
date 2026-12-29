import { useEffect, useState, type ReactNode, type RefObject } from "react";
import type { Pose } from "@realms/renderer/card/engine";
import { Edges, useHand, useLean } from "../../../components/SolidCard";

/** Half of `card-turn` in opening.css: now the card is seen from its edge. */
const HALF_TURN = 380;

type Slab = {
  /** The face is up, or on its way there. */
  turned: boolean;
  /** Without animation there is no half way. */
  instant: boolean;
  order?: number;
  sway: number;
  still: boolean;
  /** The two faces, for a page that draws its cards itself and for what is not a card. */
  children: ReactNode;
  /** The card as one solid thing with its sleeve on the back, held in this hand. */
  solid?: (hand: RefObject<Pose>) => ReactNode;
};

/** A card on the table: it lies face down and turns over once. */
export function CardSlab(props: Slab) {
  const { turned, instant, sway, still, solid } = props,
    hold = useHand(turned ? 0 : sway, still, 1, turned && instant ? 0 : Math.PI),
    turn = hold?.turn;
  // The faces of a flat card are swapped by hand: Safari shows the far side through the near one, whatever the styles say.
  const [front, setFront] = useState(turned && instant);
  useEffect(() => {
    if (!turned) return;
    turn?.(0);
    const timer = window.setTimeout(() => setFront(true), instant ? 0 : HALF_TURN);
    return () => window.clearTimeout(timer);
  }, [turned, instant, turn]);
  const side = front ? "front" : "back";
  if (!hold || !solid) return <FlatSlab {...props} side={side} />;
  return (
    <div className="card-slab solid" data-side={side}>
      <div className="booster-flip">
        <div className="booster-card-front" aria-hidden={!turned} inert={!turned}>
          {solid(hold.hand)}
        </div>
        {/* Only the light that gathers on a waiting card. */}
        <div className="booster-card-back" aria-hidden="true" />
      </div>
    </div>
  );
}

/** Two flat faces with edges, a shadow under them and light on them. */
function FlatSlab({ order = 0, sway, still, children, side }: Slab & { side: string }) {
  const { body, lean, release } = useLean(sway, still);
  return (
    <div
      className="card-slab"
      data-side={side}
      onPointerMove={lean}
      onPointerLeave={release}
      onPointerUp={release}
    >
      <span className="card-ground" aria-hidden="true" />
      <div className="card-lean" ref={body} data-lean={order}>
        <div className="booster-flip">
          <Edges />
          {children}
        </div>
      </div>
    </div>
  );
}
