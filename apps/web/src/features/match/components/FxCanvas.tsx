import { stageGeometry, useStageGeometry } from "@realms/ui/stage";
import { useEffect, useRef } from "react";
import { fxField } from "../lib/fx/field";
import { loadRocks } from "../lib/fx/sprites";

/** Sharp enough for light and sparks; more would only cost frames. */
const MAX_DENSITY = 1.5;

/** The sheet of glass over the table that every effect is painted on. */
export function FxCanvas() {
  const canvas = useRef<HTMLCanvasElement>(null),
    { width, height, scale } = useStageGeometry();
  useEffect(() => {
    const element = canvas.current!;
    fxField.attach(element);
    loadRocks();
    return () => fxField.attach(null);
  }, []);
  useEffect(() => {
    const element = canvas.current!,
      density = Math.min(
        MAX_DENSITY,
        (stageGeometry().scale || 1) * (window.devicePixelRatio || 1),
      );
    element.width = Math.round(element.offsetWidth * density);
    element.height = Math.round(element.offsetHeight * density);
  }, [width, height, scale]);
  return <canvas ref={canvas} className="fx-canvas" aria-hidden="true" />;
}
