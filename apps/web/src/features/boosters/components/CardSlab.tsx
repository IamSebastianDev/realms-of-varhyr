import { useEffect, useState, type ReactNode } from "react";
import { Edges, useLean } from "../../../components/SolidCard";

/** Half of `card-turn` in opening.css: now the card is seen from its edge. */
const HALF_TURN = 380;

/** A card with edges, a shadow under it and light on it. `children` are its faces. */
export function CardSlab({
  order = 0,
  sway,
  still,
  turned,
  instant,
  children,
}: {
  /** The face is up, or on its way there. */
  turned: boolean;
  /** Without animation there is no half way. */
  instant: boolean;
  order?: number;
  sway: number;
  still: boolean;
  children: ReactNode;
}) {
  const { body, lean, release } = useLean(sway, still);
  // The faces are swapped by hand: Safari shows the far side of a card through the near one, whatever the styles say.
  const [front, setFront] = useState(turned && instant);
  useEffect(() => {
    if (!turned) return;
    const timer = window.setTimeout(() => setFront(true), instant ? 0 : HALF_TURN);
    return () => window.clearTimeout(timer);
  }, [turned, instant]);
  return (
    <div
      className="card-slab"
      data-side={front ? "front" : "back"}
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
