import { ArrowRight } from "lucide-react";
import { factionInfo } from "@realms/content";
import { startRun, text, type AdventureDef } from "@realms/adventure";
import { FactionIcon } from "@realms/renderer/FactionIcon";
import { t as msg, useLanguage } from "@realms/ui/i18n";
import { rarest } from "../../decks/components/DeckShelf";
import { randomSeed } from "../../match/lib/session";
import "../../lobby/styles/game-setup.css";
import { cardArtUrl } from "../../../lib/cardArtUrl";
import {
  adventureContent,
  adventures,
  adventureOf,
  runIsCurrent,
  saveRun,
  useAdventureRun,
} from "../stores/adventureStore";

/** Boosters the scenes of an adventure can pay in one run, as the selection screen advertises them. */
export function advertisedBoosters(def: AdventureDef): number {
  const counts = new Map<string, number>();
  for (const event of def.events)
    for (const effect of [
      ...(event.effects ?? []),
      ...(event.choices ?? []).flatMap((c) => c.effects),
    ])
      if (effect.type === "booster")
        counts.set(effect.id, Math.max(counts.get(effect.id) ?? 0, effect.count));
  return [...counts.values()].reduce((sum, count) => sum + count, 0);
}

/** An adventure as its own painting: what it is about, what it can pay, and the way in. */
function Door({
  def,
  saved = false,
  enter,
}: {
  def: AdventureDef;
  saved?: boolean;
  enter: () => void;
}) {
  const language = useLanguage(),
    boosters = advertisedBoosters(def),
    card = rarest(
      Object.values(adventureContent.cards)
        .filter((entry) => entry.factions?.includes(def.faction))
        .map((entry) => entry.id),
    )[0],
    art = def.art ? `/adventures/${def.id}/${def.art}.webp` : card && cardArtUrl(card.id);
  return (
    <section className="adv-door" aria-label={text(def.name, language)}>
      <span
        className="adv-door-art"
        aria-hidden="true"
        style={art ? { backgroundImage: `url(${art})` } : undefined}
      />
      <p className="adv-door-facts">
        <span>
          <FactionIcon faction={def.faction} />
          {msg(factionInfo[def.faction]?.name ?? def.faction)}
        </span>
        {boosters > 0 && <span>{msg("Up to {v0} boosters", { v0: boosters })}</span>}
      </p>
      <h3>{text(def.name, language)}</h3>
      <p>{text(def.premise, language)}</p>
      <div>
        <small>
          {saved
            ? msg("Your adventure is saved.")
            : msg("Choose a route, make your choices and reach the final battle. Nothing to pay.")}
        </small>
        <button className="gold-button" onClick={enter}>
          {saved ? msg("Continue your adventure") : msg("Set out")}
          <ArrowRight size={20} />
        </button>
      </div>
    </section>
  );
}

/** Choose an adventure and set out. Entry is free, a run can be left and continued, and a finished or lost one can be started again. */
export function AdventurePicker({ onStarted }: { onStarted: () => void }) {
  useLanguage();
  const run = useAdventureRun();
  const waiting = run && run.stage !== "over" && runIsCurrent(run) ? run : null,
    saved = waiting && adventureOf(waiting.adventure);
  if (saved)
    return (
      <div className="adv-doors">
        <Door def={saved} saved enter={onStarted} />
      </div>
    );
  if (!adventures.length)
    return <p className="adv-notice">{msg("No adventures have been published yet.")}</p>;
  function start(def: AdventureDef) {
    saveRun(startRun({ def, content: adventureContent, seed: randomSeed(), now: Date.now() }));
    onStarted();
  }
  return (
    <div className="adv-doors">
      {adventures.map((def) => (
        <Door key={def.id} def={def} enter={() => start(def)} />
      ))}
    </div>
  );
}
