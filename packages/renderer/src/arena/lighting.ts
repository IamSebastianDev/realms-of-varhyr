import * as THREE from "three";

export const MAX_CARDS = 10,
  /** Lights 0-9 belong to the hollows, two to fires, the rest to whatever is being cast. */
  FIRST_FIRE = MAX_CARDS,
  FIRST_GLOW = FIRST_FIRE + 2,
  MAX_GLOWS = 4,
  MAX_LIGHTS = FIRST_GLOW + MAX_GLOWS,
  MAX_STRIKES = 6;
/** A passing light over the field: a spell in flight, a blow, a legend arriving. Its place is given in stage pixels. */
export type BoardGlow = {
  x: number;
  y: number;
  /** Height above the ground, and how far it reaches, in world units. */
  height: number;
  reach: number;
  color: string;
  power: number;
};
/** What the page's own effects ask of the battlefield, written each frame by whoever draws them. */
export type BoardEffects = {
  glows: BoardGlow[];
  /** 0..1: the field darkens around what matters. */ dim: number;
};

/**
 * What the ground needs to know about the things on it, written by the cards every frame and read by the ground
 * shader: each card throws a shadow, anything that glows lights the ground around it, and blows raise the dust.
 */
export class ArenaLighting {
  /** x, z, height above the ground, strength of the shadow. */
  readonly cards = Array.from({ length: MAX_CARDS }, () => new THREE.Vector4());
  /** cos and sin of the card's turn, and its scale. */
  readonly turns = Array.from({ length: MAX_CARDS }, () => new THREE.Vector3(1, 0, 1));
  /** Position, and reach in w. */
  readonly lights = Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4(0, 0, 0, 1));
  readonly colors = Array.from({ length: MAX_LIGHTS }, () => new THREE.Color(0, 0, 0));
  /** x, z, seconds since the blow, strength. */
  readonly strikes = Array.from({ length: MAX_STRIKES }, () => new THREE.Vector4(0, 0, 99, 0));
  /** 1 where the blow throws golden sparks as well as dust. */
  readonly gilt = new Float32Array(MAX_STRIKES);
  dim = 0;
  private next = 0;
  private age = 0;

  /** A card lands or is hit. */
  strike(x: number, z: number, strength: number, gilt = false) {
    // The cards already lying there when a match opens do not land.
    if (this.age < 1.5) return;
    this.strikes[this.next].set(x, z, 0, strength);
    this.gilt[this.next] = gilt ? 1 : 0;
    this.next = (this.next + 1) % MAX_STRIKES;
  }
  tick(delta: number) {
    this.age += delta;
    for (const s of this.strikes) s.z += delta;
  }
}
/** The opponent's row comes first. */
export const socketIndex = (own: boolean, slot: number) => (own ? 5 : 0) + slot;
