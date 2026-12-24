import { useEffect, useState } from "react";
import { useMatch } from "../../MatchContext";

/** Where nothing can be drawn in 3D, or it takes too long, the curtain opens all the same. */
const PATIENCE = 1600;

/** Dark until the battlefield has been drawn with everything on it, so that it opens as one picture. */
export function Curtain() {
  const { fieldShown } = useMatch(),
    [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), PATIENCE);
    return () => clearTimeout(timer);
  }, []);
  return <div className="match-curtain" data-open={fieldShown || late || undefined} aria-hidden />;
}
