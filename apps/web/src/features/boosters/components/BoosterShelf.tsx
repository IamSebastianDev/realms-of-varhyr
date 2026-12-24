import type { ComponentProps } from "react";
import { BoosterRow, type CarouselPack } from "./BoosterPack3D";
import { BoosterStage } from "./boosterStage";
import { StoreOffers } from "./StoreOffers3D";

/** The player's own boosters in a row. */
export function BoosterShelf({
  resting,
  ...row
}: ComponentProps<typeof BoosterRow> & { resting: boolean }) {
  const { packs, position } = row,
    front: CarouselPack = packs[((position % packs.length) + packs.length) % packs.length];
  return (
    <BoosterStage color={front.color} resting={resting}>
      <BoosterRow {...row} />
    </BoosterStage>
  );
}
/** What the store sells. */
export function StoreShelf(offers: ComponentProps<typeof StoreOffers>) {
  return (
    <BoosterStage color={offers.pack.color}>
      <StoreOffers {...offers} />
    </BoosterStage>
  );
}
