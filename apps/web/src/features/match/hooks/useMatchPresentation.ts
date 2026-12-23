import { maybeRectOf } from "@realms/ui/stage";
import { soundOrder, spellEffect } from "../../audio/catalog";
import { factionBursts, type FactionEffect } from "../lib/factionEffects";
import { useAudio } from "../../../app/providers/AudioProvider";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { CardDefinition, EnergyType, GameEvent, GameState, PlayerId } from "@realms/contracts";
import { factionInfo, registry } from "@realms/content";
import type { SlotLayout } from "@realms/renderer/Board";
import type { EnergyFlight } from "../components/EnergyFlow";
import type { SpellFx } from "../components/SpellCast";
import type { FxBatch } from "../components/ClashLayer";
import {
  buildAftermath,
  buildArrival,
  buildClash,
  buildPlay,
  landingTime,
  TOUCHDOWN,
  type ClashStep,
  type Landing,
} from "../lib/combatReplay";
import { announceDraw, clearDraws, drawsOf } from "../lib/drawFx";
import { lungeVector, useCardMotion, type Poses } from "../lib/cardMotion";
import { FLAT, setsOffFrom } from "../lib/flight";
import { clang, legend, pyre, PYRE_FLIGHT, PYRE_LEAVES } from "../lib/fx/blows";
import { fxField } from "../lib/fx/field";
import { elementColor, elementOf, SPELL_STRIKES } from "../lib/fx/elements";
import { castSpell } from "../lib/fx/spells";

/** The whole table jumps under something heavy. */
function jolt(board: HTMLElement | null) {
  board?.animate(
    [
      { transform: "translate(0, 0)" },
      { transform: "translate(0, 9px)", offset: 0.14 },
      { transform: "translate(-2px, -5px)", offset: 0.34 },
      { transform: "translate(1px, 3px)", offset: 0.58 },
      { transform: "translate(0, 0)" },
    ],
    { duration: 460, easing: "ease-out" },
  );
}
type Options = {
  sound: boolean;
  reduced: boolean;
  covered: boolean;
  slotLayout: SlotLayout[];
  viewer: PlayerId;
  hotseat: boolean;
  initial: GameState;
  screen: string;
  historyIndex: number | null;
  boardRef: RefObject<HTMLDivElement | null>;
  poolRef: RefObject<HTMLDivElement | null>;
  enemyPoolRef: RefObject<HTMLDivElement | null>;
};
/** The opponent's spell is held up to be read before it takes effect. */
const READING = 0.75;
const RAD = Math.PI / 180;
const heft = (card: CardDefinition | undefined) =>
  !card
    ? 0.75
    : card.legendary
      ? 1.9
      : 0.55 +
        Math.min(
          0.75,
          0.13 *
            (card.cost.generic + Object.values(card.cost.factions).reduce((sum, n) => sum + n, 0)),
        );

/** Presentation follows accepted transitions. It never applies commands or changes a session's state. */
export function useMatchPresentation({
  sound,
  reduced,
  covered,
  slotLayout,
  viewer,
  hotseat,
  initial,
  screen,
  historyIndex,
  boardRef,
  poolRef,
  enemyPoolRef,
}: Options) {
  const { playEffect } = useAudio(),
    spellStep = useRef(false);
  const [energyFlights, setEnergyFlights] = useState<EnergyFlight[]>([]),
    [spellCasts, setSpellCasts] = useState<SpellFx[]>([]);
  const [factionEffects, setFactionEffects] = useState<FactionEffect[]>([]);
  const [clash, setClash] = useState<{ steps: ClashStep[]; i: number } | null>(null),
    posesRef = useRef<Poses>({}),
    stepping = useRef(false);
  const clashBatches = useMemo<FxBatch[]>(
    () =>
      clash
        ? clash.steps.slice(0, clash.i + 1).map((step, j) => ({
            key: `s${j}`,
            poses: j === clash.i ? step.poses : [],
            pops: step.pops,
            ms: step.ms,
            caption: j === clash.i ? step.caption : undefined,
          }))
        : [],
    [clash],
  );
  useCardMotion(clash ? clash.steps[clash.i] : null, slotLayout, viewer, posesRef);
  /** Everything that plays when the game moves on, for a local move or an opponent's: sound, energy and spell flights, and the fight replay. */
  const present = useCallback(
    (before: GameState, after: GameState, events: GameEvent[], key: string) => {
      if (sound) {
        const tone = soundOrder.find((type) => events.some((e) => e.type === type));
        if (tone === "spell.cast") {
          const cast = events.find((e) => e.type === "spell.cast"),
            card = cast?.cardId
              ? (after.cards[cast.cardId] ?? before.cards[cast.cardId])
              : undefined;
          const effect = card ? spellEffect(registry.cards[card.definitionId]) : "spell.cast";
          if (reduced || covered || card?.owner === viewer) playEffect(effect);
          else window.setTimeout(() => playEffect(effect), READING * 1000);
        } else if (tone) {
          // A card that is flown in is heard when it touches down.
          const flown =
            tone === "card.played" &&
            !reduced &&
            !covered &&
            !hotseat &&
            events.some((e) => e.type === tone && after.cards[e.cardId ?? ""]?.zone === "board");
          if (!flown) playEffect(tone);
        }
      }
      spellStep.current = events.some((e) => e.type === "spell.cast");
      if (reduced || covered) return;
      if (!hotseat)
        for (const draw of drawsOf(before, after, events, key, viewer)) announceDraw(draw);
      const bursts = factionBursts(before, after, events, registry, key);
      if (bursts.length) setFactionEffects((list) => [...list, ...bursts].slice(-20));
      const board = maybeRectOf(boardRef.current),
        at = (slot: SlotLayout) =>
          board && {
            x: board.left + slot.x + slot.width / 2,
            y: board.top + slot.y + slot.height / 2,
          };
      if (board) {
        for (const e of events.filter((e) => e.type === "energy.generated" && e.cardId)) {
          const card = before.cards[e.cardId!] ?? after.cards[e.cardId!];
          if (!card) continue;
          const slot = slotLayout.find((s) => s.player === card.controller && s.slot === card.slot),
            pool = maybeRectOf((card.controller === viewer ? poolRef : enemyPoolRef).current);
          const colors = Object.entries(after.players[card.controller].energy).flatMap(
            ([color, amount]) =>
              Array.from(
                {
                  length: Math.min(
                    4,
                    Math.max(
                      0,
                      amount! - (before.players[card.controller].energy[color as EnergyType] ?? 0),
                    ),
                  ),
                },
                () => factionInfo[color as EnergyType].color,
              ),
          );
          const from = slot && at(slot);
          if (from && pool && colors.length)
            setEnergyFlights((f) => [
              ...f.slice(-3),
              {
                id: `${key}-${e.seq}`,
                player: card.controller,
                from,
                to: { x: pool.left + pool.width / 2, y: pool.top + pool.height / 2 },
                colors,
              },
            ]);
        }
        // Spells leave the board at once, so reveal each one and trace it to whatever it strikes.
        const spotOf = (id: string) => {
          if (id === "p1" || id === "p2") {
            const pool = maybeRectOf(
              document.querySelector(`.player-hud.${id === viewer ? "own" : "opponent"} .hud-hero`),
            );
            return pool && { x: pool.left + pool.width / 2, y: pool.top + pool.height / 2 };
          }
          const target = before.cards[id],
            slot =
              target?.zone === "board"
                ? slotLayout.find((l) => l.player === target.controller && l.slot === target.slot)
                : undefined;
          return slot && at(slot);
        };
        const casts = events
          .filter((e) => e.type === "spell.cast" && e.cardId && after.cards[e.cardId])
          .map((e): SpellFx => {
            const instance = after.cards[e.cardId!],
              card = registry.cards[instance.definitionId],
              mine = instance.owner === viewer;
            // Whoever it names, or else everyone it hurt, healed or destroyed.
            const struck = e.target
              ? [e.target]
              : events
                  .filter(
                    (x) =>
                      x.seq > e.seq &&
                      ["damage.dealt", "life.restored", "creature.destroyed"].includes(x.type),
                  )
                  .map((x) => (x.type === "creature.destroyed" ? x.cardId : x.target));
            return {
              id: `${key}-${e.seq}`,
              card,
              caster: mine ? "mine" : "theirs",
              element: elementOf(card),
              delay: mine ? 0 : READING,
              start: setsOffFrom(instance.id, instance.owner, viewer)?.at,
              from: { x: board.left + board.width / 2, y: board.top + board.height / 2 },
              to: [...new Set(struck)].flatMap((id) => (id && spotOf(id)) || []),
            };
          });
        for (const cast of casts) {
          const hand = maybeRectOf(
            document.querySelector(cast.caster === "mine" ? ".hand-scroll" : ".enemy-hand"),
          );
          fxField.run(
            castSpell({
              ...cast,
              home: hand && { x: hand.left + hand.width / 2, y: hand.top + hand.height / 2 },
            }),
            cast.delay,
          );
          if (cast.to.length && (cast.element === "stone" || cast.element === "lightning"))
            window.setTimeout(() => jolt(boardRef.current), (cast.delay + SPELL_STRIKES) * 1000);
        }
        if (casts.length) setSpellCasts((list) => [...list.slice(-1), ...casts]);
      }
      // A fight is replayed one exchange at a time; anything else gets numbers over what was hurt and a dissolve for the fallen.
      if (hotseat) return;
      const played = events.find((e) => e.type === "card.played" && e.cardId)?.cardId,
        cast = events.find((e) => e.type === "spell.cast" && e.cardId && after.cards[e.cardId]);
      // Every card that is new on the board comes down onto it: the played one from its hand, others out of the air.
      const landings: Record<string, Landing> = {};
      for (const player of ["p1", "p2"] as const)
        for (const id of after.players[player].board) {
          if (!id || before.cards[id]?.zone === "board") continue;
          const slot = slotLayout.find(
              (s) => s.player === player && s.slot === after.cards[id].slot,
            ),
            centre = slot && at(slot);
          if (!slot || !centre) continue;
          const card = registry.cards[after.cards[id].definitionId],
            start = id === played ? setsOffFrom(id, player, viewer) : null;
          landings[id] = {
            x: start ? start.at.x - centre.x : 0,
            y: start ? start.at.y - centre.y : -34,
            s: start ? start.at.width / slot.width / 1.07 : 1.1,
            pitch: start && !start.hidden ? (FLAT - start.at.rx) * RAD : 0,
            roll: start?.hidden ? Math.PI : -(start?.at.ry ?? 0) * RAD,
            weight: heft(card),
            legend: id === played && !!card?.legendary,
          };
        }
      let steps: ClashStep[] = [];
      if (before.combat?.stage === "review" && events.some((e) => e.type === "damage.dealt"))
        steps = buildClash(before, events, registry);
      else if (played && landings[played])
        steps = buildPlay(after, events, registry, played, landings);
      const caster = cast && after.cards[cast.cardId!];
      if (!steps.length)
        steps = buildAftermath(
          after,
          events,
          registry,
          caster ? (SPELL_STRIKES + (caster.owner === viewer ? 0 : READING)) * 1000 : 0,
          caster && elementColor[elementOf(registry.cards[caster.definitionId])],
        );
      if (!steps.length) steps = buildArrival(after, landings);
      // A spell that leaves the board as it was is still seen before a question about it, or the opponent's next move, covers it.
      if (!steps.length && caster && (after.pending || caster.owner !== viewer))
        steps = [
          {
            state: after,
            poses: [],
            pops: [],
            ms: (SPELL_STRIKES + (caster.owner === viewer ? 0.2 : READING + 0.2)) * 1000,
            kind: "combat",
          },
        ];
      setClash(steps.length ? { steps, i: 0 } : null);
    },
    [
      playEffect,
      sound,
      reduced,
      covered,
      slotLayout,
      viewer,
      hotseat,
      boardRef,
      poolRef,
      enemyPoolRef,
    ],
  );
  // Each step is heard and lit as it is shown: the landing, the lunge, the blow and the fall. A spell's own damage already has its sound.
  const shown = useRef({ slotLayout, viewer });
  shown.current = { slotLayout, viewer };
  useEffect(() => {
    const step = clash?.steps[clash.i];
    if (!step) return;
    const heard = (name: string) => sound && playEffect(name),
      timers: number[] = [];
    const { slotLayout, viewer } = shown.current,
      board = maybeRectOf(boardRef.current);
    if (step.poses.some((p) => p.mode === "lunge")) heard("combat.attack");
    if (!spellStep.current && step.pops.some((p) => p.tone === "damage" || p.tone === "lethal"))
      heard("combat.hit");
    if (step.poses.some((p) => p.mode === "die")) heard("creature.die");
    const striker = step.poses.find((p) => p.mode === "strike"),
      way = striker ? lungeVector(striker, slotLayout, viewer) : ([0, 0] as const);
    for (const pose of step.poses) {
      const slot = slotLayout.find((s) => s.player === pose.player && s.slot === pose.slot);
      if (!board || !slot) continue;
      const [dx, dy] = pose.lunged ? lungeVector(pose, slotLayout, viewer) : [0, 0],
        box = {
          x: board.left + slot.x + slot.width / 2 + dx,
          y: board.top + slot.y + slot.height / 2 + dy,
          w: slot.width,
          h: slot.height,
        };
      if (pose.landing) {
        const touch = landingTime(pose.landing) * TOUCHDOWN;
        timers.push(window.setTimeout(() => heard("card.play"), touch - 40));
        if (pose.landing.legend) {
          fxField.run(legend(box, touch / 1000));
          timers.push(window.setTimeout(() => jolt(boardRef.current), touch));
        }
      } else if (pose.mode === "die") {
        const pile = document.querySelector<HTMLElement>(
            `.hud-piles.${step.state.cards[pose.id]?.owner === viewer ? "own" : "opponent"} .hud-discard`,
          ),
          to = maybeRectOf(pile),
          seconds = step.ms / 1000;
        fxField.run(
          pyre(
            box,
            to && { x: to.left + to.width / 2, y: to.top + to.height / 2 },
            seconds,
            pose.fire ?? "#ff8a3c",
          ),
        );
        // The pile flares up as the last sparks reach it, which is after this step has ended.
        window.setTimeout(
          () =>
            pile?.animate(
              [
                { filter: "brightness(1)" },
                { filter: "brightness(1.9)", offset: 0.25 },
                { filter: "brightness(1)" },
              ],
              { duration: 520, easing: "ease-out" },
            ),
          (seconds * PYRE_LEAVES + PYRE_FLIGHT) * 1000,
        );
      } else if (pose.mode === "strike" && !spellStep.current) {
        const pop = step.pops.find((p) => p.tone !== "heal");
        fxField.run(
          clang(
            { x: box.x + way[0] * 0.26, y: box.y + way[1] * 0.26 },
            { x: way[0], y: way[1] },
            Number(pop?.text.replace(/\D/g, "")) || 1,
          ),
        );
      }
    }
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [clash, sound, playEffect, boardRef]);
  useEffect(() => {
    if (!clash) return;
    const timer = setTimeout(
      () => setClash((c) => c && (c.i + 1 < c.steps.length ? { ...c, i: c.i + 1 } : null)),
      clash.steps[clash.i].ms,
    );
    return () => clearTimeout(timer);
  }, [clash]);
  // On the first run there is nothing to drop, and a dialog may already have dealt its cards in this very commit.
  const ready = useRef(false);
  useEffect(() => {
    setClash(null);
    if (ready.current) clearDraws();
  }, [viewer, initial, reduced, screen]);
  // A cover going up drops what was playing; one coming down must not, since the dialog behind it has just dealt its cards.
  useEffect(() => {
    if (!covered) return;
    fxField.clear();
    setClash(null);
    clearDraws();
  }, [covered]);
  // Stepping through a replay plays each step's fight; jumping around clears whatever was playing.
  useEffect(() => {
    if (stepping.current) {
      stepping.current = false;
      return;
    }
    fxField.clear();
    setClash(null);
    setSpellCasts([]);
    setEnergyFlights([]);
    setFactionEffects([]);
    if (ready.current) clearDraws();
  }, [historyIndex]);
  useEffect(() => {
    ready.current = true;
    return () => {
      ready.current = false;
    };
  }, []);
  useEffect(() => {
    if (!clash) return;
    const skip = (event: KeyboardEvent) => {
      if (event.key === " " || event.key === "Enter" || event.key === "Escape") {
        event.preventDefault();
        fxField.clear();
        setClash(null);
      }
    };
    window.addEventListener("keydown", skip);
    return () => window.removeEventListener("keydown", skip);
  }, [clash]);
  useEffect(() => {
    if (!spellCasts.length) return;
    const timer = setTimeout(() => setSpellCasts([]), 2600);
    return () => clearTimeout(timer);
  }, [spellCasts]);
  useEffect(() => {
    setSpellCasts([]);
  }, [viewer, initial, reduced, covered]);
  useEffect(() => {
    if (!energyFlights.length) return;
    const timer = setTimeout(() => setEnergyFlights([]), 1600);
    return () => clearTimeout(timer);
  }, [energyFlights]);
  useEffect(() => {
    setEnergyFlights([]);
  }, [viewer, initial, reduced, covered]);
  useEffect(() => {
    if (!factionEffects.length) return;
    const timer = setTimeout(() => setFactionEffects([]), 2300);
    return () => clearTimeout(timer);
  }, [factionEffects]);
  useEffect(() => {
    setFactionEffects([]);
  }, [viewer, initial, reduced, covered, screen]);
  return {
    factionEffects,
    setFactionEffects,
    clash,
    setClash,
    posesRef,
    energyFlights,
    setEnergyFlights,
    spellCasts,
    setSpellCasts,
    clashBatches,
    present,
    stepping,
  };
}
