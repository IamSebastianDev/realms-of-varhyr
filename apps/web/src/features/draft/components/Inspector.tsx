import type { CardDefinition } from "@realms/contracts";
import { CardOverlay } from "../../../components/CardOverlay";

/** Reads cards during a draft, as the collection does. */
export function Inspector({
  card,
  reduced,
  close,
}: {
  card: CardDefinition;
  reduced: boolean;
  close: () => void;
}) {
  return (
    <CardOverlay
      card={card}
      reduced={reduced}
      close={close}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          close();
        }
      }}
    />
  );
}
