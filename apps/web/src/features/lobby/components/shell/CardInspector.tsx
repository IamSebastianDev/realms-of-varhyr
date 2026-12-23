import { CardOverlay } from "../../../../components/CardOverlay";
import { CardPurchase } from "../../../store/components/CardPurchase";
import { Plus } from "lucide-react";
import { buyCollectionCard } from "../../../collection/lib/collection";
import { deckCardAvailability } from "../../../decks/lib/decks";
import { t as msg } from "@realms/ui/i18n";
import { registry } from "@realms/content";
import { updateCollection } from "../../../collection/stores/collectionStore";
import { useState } from "react";
import { useCardAppearance } from "@realms/renderer/CardStyles";
import type { CardAppearance } from "@realms/renderer/CardStyles";
import type { CardDefinition } from "@realms/contracts";
import { CardStyleControls } from "../../../card-styles/components/CardStyleControls";

import { useLobbyContext } from "../../LobbyContext.tsx";

/** Reads a card of the collection, of an opened booster or of the deck being built; styles and copies are bought here. */
export function CardInspector() {
  const { inspected } = useLobbyContext();
  return inspected ? <InspectorContents card={inspected} /> : null;
}

function InspectorContents({ card }: { card: CardDefinition }) {
  const equipped = useCardAppearance(card);
  /** A style tried on; it belongs to one card and is gone with the next. */
  const [tried, setTried] = useState<{ id: string; appearance: CardAppearance } | null>(null),
    preview = tried?.id === card.id ? tried.appearance : equipped;
  const {
    add,
    booster,
    cards,
    collection,
    detailRef,
    draft,
    props,
    screen,
    setInspected,
    trapDetailFocus,
  } = useLobbyContext();
  // Where the card was opened decides what lies next to it.
  const row = booster
      ? booster.cards.map((entry) => registry.cards[entry.id]!)
      : screen === "cards"
        ? cards
        : [],
    at = row.findIndex((entry) => entry.id === card.id),
    neighbour = (by: number) => {
      const other = at < 0 ? undefined : row[at + by];
      return other && other.id !== card.id ? () => setInspected(other) : undefined;
    };
  return (
    <CardOverlay
      card={card}
      reduced={props.reduced}
      appearance={preview}
      close={() => setInspected(null)}
      previous={neighbour(-1)}
      next={neighbour(1)}
      dialogRef={detailRef}
      onKeyDown={trapDetailFocus}
      actions={
        <>
          <CardStyleControls
            card={card}
            collection={collection}
            preview={preview}
            onPreview={(appearance) => setTried({ id: card.id, appearance })}
          />
          <div className="card-copies">
            <CardPurchase
              key={card.id}
              card={card}
              collection={collection}
              buy={() => updateCollection((current) => buyCollectionCard(current, card))}
            />
            {screen === "builder" && (
              <button
                className="gold-button"
                disabled={!deckCardAvailability(draft.cards, card.id, registry).remaining}
                onClick={() => add(card.id)}
              >
                {msg("Add to deck")}
                <Plus size={16} />
              </button>
            )}
          </div>
        </>
      }
    />
  );
}
