import type { CardDefinition } from "@realms/contracts";
import { t as msg } from "@realms/ui/i18n";
import { CardReader } from "../../../components/CardReader";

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
    <CardReader
      card={card}
      reduced={reduced}
      close={close}
      onKeyDown={(event) => {
        if (event.key === msg("Escape")) {
          event.stopPropagation();
          close();
        }
      }}
    />
  );
}
