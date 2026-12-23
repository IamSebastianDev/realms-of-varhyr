import {
  eventOf,
  options,
  type AdventureDef,
  type EnemyDef,
  type RunState,
} from "@realms/adventure";
import { registry } from "@realms/content";
import type { Air, Fire, Picture } from "./painting";
import placeFires from "./places.json";

export const adventureMediaRoot = "/adventures/shared";
const table = `${adventureMediaRoot}/table`;
/** The table, baked by tools/adventure-table: everything flat, where the map lies on it, the shadows of the pieces. */
export const tablePictures = [
  `${table}/ground.webp`,
  `${table}/sheet.webp`,
  `${table}/shadows.webp`,
];
export const tableModels = `${table}/models.bin`;
export const mapPicture = (def: AdventureDef) =>
  def.mapArt
    ? `/adventures/${def.id}/${def.mapArt}.webp`
    : `${adventureMediaRoot}/textures/parchment.webp`;

/** Where cards change hands: rendered by tools/adventure-table/places.py, their fires lit by the painting's shader. */
export type PlaceName = "spoils" | "market" | "camp";
/** Framed so in places.py: 2160 × 1230 where the stage is 1600 × 900, the middle of the cloth 590 down. */
const room = { wide: 2160 / 900, high: 1230 / 900, spot: 590 / 1230, at: 430 / 900 };
const place = (name: PlaceName, air: Air): Picture => ({
  url: `${adventureMediaRoot}/places/${name}.webp`,
  fires: placeFires[name] as unknown as Fire[],
  air,
  room,
});
export const places: Record<PlaceName, Picture> = {
  spoils: place("spoils", "dust"),
  market: place("market", "dust"),
  camp: place("camp", "embers"),
};

/** What is in the air of a painting, where it is not just dust in the light. */
const airOf: Record<string, Air> = {
  "burned-village": "embers",
  "story-council": "embers",
  "moor-storm": "rain",
};
const drawn = new Map<string, Picture>();
export function paintingOf(def: AdventureDef, name?: string): Picture | null {
  if (!name) return null;
  const url = `/adventures/${def.id}/${name}.webp`;
  if (!drawn.has(url)) drawn.set(url, { url, air: airOf[name] ?? "dust" });
  return drawn.get(url)!;
}
/** The picture an adventure closes with: the scene it ended in, or, for a run cut short, the land it was fought for. */
export function endPainting(def: AdventureDef, run: RunState) {
  const last = def.nodes.find((node) => node.id === run.at),
    event = run.result === "won" && last?.event ? eventOf(def, last.event) : undefined;
  return paintingOf(def, event?.beats.at(-1)?.art ?? event?.art ?? def.art);
}

/** The pictures that can come up next: in the open scene, and at the places one step ahead. */
export function picturesNear(def: AdventureDef, run: RunState): Picture[] {
  if (run.stage === "over") return [];
  const { view } = run,
    scene = view?.kind === "event" ? eventOf(def, view.event) : undefined,
    found = [
      ...(scene?.beats.map((beat) => paintingOf(def, beat.art ?? scene.art)) ?? []),
      view?.kind === "battle" ? places.spoils : null,
    ];
  if (!view)
    for (const id of options(run, def)) {
      const node = def.nodes.find((entry) => entry.id === id),
        event = node?.event ? eventOf(def, node.event) : undefined;
      if (node?.type === "shop") found.push(places.market);
      else if (node?.type === "improve") found.push(places.camp);
      else if (event) found.push(paintingOf(def, event.beats[0]?.art ?? event.art));
    }
  return [...new Set(found.filter((picture) => picture !== null))];
}

const rank = { common: 0, rare: 1, legendary: 2 };
/** Who rides in front of an enemy: creatures of its deck, the most notable first. Shown where it has no painting. */
export function vanguard(enemy: EnemyDef) {
  const cost = (id: string) => {
    const { generic, factions } = registry.cards[id].cost;
    return Object.values(factions).reduce((sum: number, n) => sum + (n ?? 0), generic);
  };
  return Object.keys(enemy.deck)
    .filter((id) => registry.cards[id]?.type === "creature" && registry.cards[id].art)
    .sort((a, b) => {
      const [x, y] = [registry.cards[a], registry.cards[b]];
      return (
        Number(y.factions.includes(enemy.faction)) - Number(x.factions.includes(enemy.faction)) ||
        rank[y.rarity] - rank[x.rarity] ||
        cost(b) - cost(a) ||
        (a < b ? -1 : 1)
      );
    })
    .slice(0, 3)
    .map((id) => registry.cards[id]);
}

export const adventureArtworkUrls = (def: AdventureDef) => [
  ...tablePictures,
  ...Object.values(places).map((place) => place.url),
  mapPicture(def),
  ...[
    def.art,
    ...def.events.map((event) => event.art),
    ...def.events.flatMap((event) => event.beats.map((beat) => beat.art)),
    ...def.enemies.map((enemy) => enemy.art),
  ]
    .filter((name): name is string => Boolean(name))
    .map((name) => `/adventures/${def.id}/${name}.webp`),
];
