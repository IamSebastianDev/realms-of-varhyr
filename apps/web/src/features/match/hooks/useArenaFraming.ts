import { useMemo } from "react";
import { arenaView } from "@realms/renderer/arena/camera";
import { useStageGeometry } from "@realms/ui/stage";

/** Where the battlefield stands on the stage: shared by the live board and the still picture behind it. */
export function useArenaFraming() {
  const { width, height, safe } = useStageGeometry();
  return useMemo(() => arenaView(width || 1600, height || 900, safe), [width, height, safe]);
}
