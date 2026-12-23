import { lazy, Suspense, useEffect, useRef, useState, type RefObject } from "react";
import { t as msg } from "@realms/ui/i18n";
import { useAudio } from "../../../app/providers/AudioProvider";
import { SceneBoundary } from "../../boosters/components/packScene";
import { cardBackArt } from "../../card-backs/lib/cardBacks";
import { useCardBack } from "../../card-backs/stores/cardBackStore";
import { draftPack } from "../lib/factionTools";

const OpeningScene3D = lazy(() => import("../../boosters/components/OpeningScene3D"));

/** Eight packs are opened in a draft, so this one does not strain for long. */
const CHARGE = 1.05;

/** A round begins: its pack tears open over the table and its cards fly to their places. A tap skips it. */
export function PackDeal({
  faction,
  table,
  done,
}: {
  faction: string;
  /** Its children are where the cards will lie. */
  table: RefObject<HTMLElement | null>;
  done: () => void;
}) {
  const area = useRef<HTMLDivElement>(null),
    [began, setBegan] = useState(false),
    sleeve = cardBackArt(useCardBack(undefined)),
    { playEffect } = useAudio(),
    [pack] = useState(() => draftPack("draft-first", faction));
  useEffect(() => {
    if (!began) return;
    const timers = [
      window.setTimeout(() => playEffect("pack.open"), 0),
      window.setTimeout(() => playEffect("pack.burst"), CHARGE * 1000),
    ];
    return () => timers.forEach(window.clearTimeout);
  }, [began, playEffect]);
  /** Middle and width of every place in the scene's own pixels, from its top left corner. */
  const places = () => {
    const box = area.current?.getBoundingClientRect();
    if (!box || !table.current) return [];
    const scale = box.width / area.current!.offsetWidth || 1;
    return [...table.current.children].map((tile) => {
      const at = tile.getBoundingClientRect();
      return {
        x: (at.left + at.width / 2 - box.left) / scale,
        y: (at.top + at.height / 2 - box.top) / scale,
        width: at.width / scale,
      };
    });
  };
  return (
    <div className="draft-deal" ref={area} data-began={began} onClick={done}>
      <SceneBoundary onError={done} fallback={null}>
        <Suspense fallback={null}>
          <OpeningScene3D
            pack={pack}
            tagline={msg("SIX CARDS")}
            sleeve={sleeve}
            charge={CHARGE}
            places={places}
            began={() => setBegan(true)}
            done={done}
            showPack
            flares={[]}
            flareDone={() => {}}
          />
        </Suspense>
      </SceneBoundary>
    </div>
  );
}
