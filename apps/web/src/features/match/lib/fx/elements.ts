import { spellEffect } from "../../../audio/catalog";
import type { Point } from "./field";

/** What a spell is made of, which decides how it looks: the kinds follow the paintings on the cards. */
export type Element =
  | "fire"
  | "ice"
  | "water"
  | "lightning"
  | "arcane"
  | "curse"
  | "light"
  | "stone"
  | "steel"
  | "wild";
/** The light each element throws, also used for the frame of the card that is cast. */
export const elementColor: Record<Element, string> = {
  fire: "#ff8a3c",
  ice: "#9fd4ff",
  water: "#5fd0c4",
  lightning: "#b9c6ff",
  arcane: "#86aaff",
  curse: "#5fd68f",
  light: "#ffd98a",
  stone: "#d3b78c",
  steel: "#e9c9a0",
  wild: "#b7d65a",
};
const looks: Record<string, Element> = {
  "arcane-missile": "arcane",
  "refuse-entry": "arcane",
  peek: "arcane",
  "search-the-archives": "arcane",
  "strike-the-hammer": "lightning",
  "storm-surge": "water",
  "weather-the-storm": "water",
  avalanche: "ice",
  "call-of-the-wolf": "ice",
  "winds-of-the-north": "ice",
  rockslide: "stone",
  volley: "steel",
  puncture: "steel",
  assassination: "steel",
  revenge: "steel",
  death: "curse",
  "plague-wind": "curse",
  "raise-undead": "curse",
  "grave-exchange": "curse",
  "aspect-of-healing": "wild",
  "form-of-the-bear": "wild",
  "battlefield-hymn": "light",
  "borrowed-wisdom": "light",
  "cleansing-light": "light",
  "close-ranks": "light",
  "council-of-the-marches": "light",
  "find-gold": "light",
  "lost-depeche": "light",
  "moment-of-glory": "light",
  "return-home": "light",
  enrage: "fire",
  "goblin-siege-weapon": "fire",
  sabotage: "fire",
};
/** A card not listed looks the way it sounds. */
export const elementOf = (card: Parameters<typeof spellEffect>[0]): Element => {
  const sound = spellEffect(card).slice("spell.".length);
  return looks[card.id] ?? (sound in elementColor ? (sound as Element) : "arcane");
};
/** Seconds after the cast at which a spell leaves its card, and at which it strikes. The numbers appear on the strike. */
export const SPELL_LEAVES = 0.46,
  SPELL_STRIKES = 1.02;

export type Cast = {
  element: Element;
  from: Point;
  /** What it strikes; none for a spell that only helps its caster. */
  to: Point[];
  /** The caster's hand, where a spell without a target sends its gifts. */
  home?: Point;
};
