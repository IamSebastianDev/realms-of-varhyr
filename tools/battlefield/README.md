# Battlefields

Every match is played on one of these, picked from the match's id, so both players, a resumed match and a replay all see the same one:

| Scene   | Place                                                                                               |
| ------- | --------------------------------------------------------------------------------------------------- |
| `road`  | An old road through the northern woods: earth and sunken cobbles, a dragon's skull, a rune stone    |
| `hall`  | The floor of a king's hall: worn oak planks and straw, a bearskin, the hearth                       |
| `lake`  | A frozen lake at dusk: black ice and dirty snow, a longship caught in the ice, a sledge             |
| `shore` | A black shore at low tide: rippled sand and weed, a sea serpent's bones, a boat drawn up, an anchor |

They share one mood. The field stays dark, even and muted, because the cards are what players look at, and the slots are only shallow hollows in it. Anything with a shape of its own belongs at the edges, there is one small fire to the east, and a low line of something natural divides the two sides.

Blender renders the still parts once; the game adds the light, the shadows and the little that moves.

```sh
node tools/battlefield/build.mjs                    # render and pack all of them (about a minute each on an M-series Mac)
node tools/battlefield/build.mjs hall --samples=32  # one of them, quicker and grainier
node tools/battlefield/build.mjs --pack             # pack the last renders again
```

Needs Blender 4.1 (`BLENDER=/path/to/blender` if it is not in `/Applications`).

| File          | What it does                                                                         |
| ------------- | ------------------------------------------------------------------------------------ |
| `scenes/*.py` | One battlefield each: ground, props, light                                           |
| `field.py`    | What they share: the shape of the field, and ways to put things on it                |
| `sculpt.py`   | The sculpted pieces: bones, ships, arms, gear, rune stone                            |
| `kit.py`      | Materials, scattering, terrain, and the hollows the cards lie in                     |
| `render.py`   | Camera, light, and the extra pictures the game's shader needs                        |
| `rocks.py`    | The boulders that rockslides throw (`node build.mjs rocks`)                          |
| `dial.py`     | The turn button: brooch, cap and the light in its garnets (`node build.mjs dial`)    |
| `plates.py`   | The bronze of the interface: buttons, choices, rims, beads (`node build.mjs plates`) |

To add a battlefield, write `scenes/<name>.py` with a `build()` that returns its light and air, and run the build. Nothing in the game needs to change.

The build writes `packages/renderer/src/arena/scenes.json` (sun, fires, dust, mist, snow) and `public/art/battlefield/<name>/*.webp`:

- `ground`: the picture.
- `relief`: surface direction and height, so cards and the fire can light the ground.
- `masks`: coals that glow, and plants that move in the wind.
- `still`: a small copy, shown while the live one loads.

The camera in `render.py` and `kit.py` must match `packages/renderer/src/arena/camera.ts`, or the cards will not sit in their hollows.
