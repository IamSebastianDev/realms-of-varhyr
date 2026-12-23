import { useEffect, useRef, useState } from "react";
import { easel, type Picture } from "../lib/painting";

/** A picture behind a scene. It moves a little; with motion off, or without WebGL, it hangs still. */
export function Painting({ picture, reduced }: { picture: Picture | null; reduced: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"blank" | "ready" | "flat">("blank");
  useEffect(() => {
    const made = easel();
    if (!made) return setState("flat");
    const { canvas } = made,
      lost = () => setState("flat");
    made.stand(frame.current!, reduced, () => setState("ready"));
    canvas.addEventListener("webglcontextlost", lost);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      // The next scene may already have taken it over.
      if (canvas.parentElement === frame.current || !canvas.parentElement) made.rest();
      setState("blank");
    };
  }, [reduced]);
  useEffect(() => {
    if (picture) easel()?.show(picture);
  }, [picture, reduced]);
  return (
    <div
      ref={frame}
      className={`adv-painting is-${state}`}
      aria-hidden="true"
      style={picture && state === "flat" ? { backgroundImage: `url("${picture.url}")` } : undefined}
    />
  );
}
