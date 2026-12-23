import { CardPanel } from "@realms/ui/CardDetail";
import { t as msg } from "@realms/ui/i18n";
import { positionName } from "@realms/contracts";
import { registry } from "@realms/content";
import { effectiveCost } from "@realms/core";

import { useMatch } from "../../MatchContext";

/** What a card on the board or in the hand is: under the pointer, or pinned until it is closed. */
export function CardPreview() {
  const {
    actionCard,
    closePreview,
    covered,
    drag,
    panel,
    preview,
    previewCard,
    previewDef,
    previewStats,
    reduced,
    state,
    view,
  } = useMatch();
  if (
    !preview ||
    !previewCard ||
    !previewDef ||
    actionCard ||
    drag ||
    panel ||
    covered ||
    (view.pending && view.pending.kind !== "mulligan") ||
    state.outcome
  )
    return null;
  return (
    <CardPanel
      anchor={preview}
      close={preview.pinned ? closePreview : undefined}
      card={
        previewCard.zone === "hand"
          ? { ...previewDef, cost: effectiveCost(view, previewCard.id, registry) }
          : previewDef
      }
      reduced={reduced}
      stats={
        previewStats
          ? { ...previewStats, defense: previewStats.defense - previewCard.damage }
          : undefined
      }
      state={
        previewCard.zone === "board" ? (
          <>
            {msg(positionName(previewCard.slot) ?? "")} ·{" "}
            {previewCard.exhausted
              ? msg("Exhausted · can still block")
              : previewDef.type === "holding"
                ? msg("Ready · can block{v0}", {
                    v0: previewDef.abilities.some((b) => registry.abilities[b.id].activate)
                      ? " or activate"
                      : "",
                  })
                : msg("Ready to channel or attack{v0}", {
                    v0: previewDef.abilities.some((b) => registry.abilities[b.id].activate)
                      ? " · can activate"
                      : "",
                  })}
            {previewCard.damage > 0 ? msg(" · {v0} damage", { v0: previewCard.damage }) : ""}
          </>
        ) : undefined
      }
    />
  );
}
