import type { CardDefinition, EnergyType, Pool } from "@realms/contracts";
import { factionInfo } from "@realms/content";
import { factionIconPaths } from "@realms/renderer/factionIcons";

/**
 * The print of a solid card, painted twice: `ink` is what one sees, `relief` what it is made of, written as a colour: red is
 * how high a place stands (128 is the plain card), green how much of it is metal, blue how polished it is.
 * Everything is measured in thousandths of the card's width.
 */
const W = 1000,
  H = (W * 720) / 512;
type Ink = CanvasRenderingContext2D;
const stuff = (height: number, metal: number, polish: number) =>
  `rgb(${Math.round(height * 255)},${Math.round(metal * 255)},${Math.round(polish * 255)})`;

type Shape = { path: Path2D; line?: number };
let shapes: Record<"attack" | "defense" | "any", Shape> | undefined;
/** Made at the first card: there is no Path2D where the rules are tested. */
const icons = () =>
  (shapes ??= {
    attack: {
      path: new Path2D(
        "M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M14.5 6.5 18 3h3v3l-3.5 3.5M5 14l4 4M7 17l-3 3M3 19l2 2",
      ),
      line: 2.1,
    },
    defense: {
      path: new Path2D(
        "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
      ),
      line: 2.1,
    },
    any: { path: new Path2D("M12 3l8 9-8 9-8-9 8-9Z"), line: 2 },
  });
const emblems = new Map<string, Path2D>();
function emblem(faction: string) {
  let path = emblems.get(faction);
  if (!path) {
    path = new Path2D();
    for (const d of factionIconPaths[faction] ?? factionIconPaths.neutral)
      path.addPath(new Path2D(d));
    emblems.set(faction, path);
  }
  return path;
}

/** What the frame is made of. Creatures wear bronze, spells blue steel, holdings stone, legendaries gold. */
type Look = {
  /** Frame from the light to the dark corner, the bright lines on it, and writing. */
  frame: [string, string, string];
  line: string;
  word: string;
  /** How wide the frame is, and whether it is metal. */
  width: number;
  metal: number;
};
const looks: Record<"creature" | "spell" | "holding" | "legendary", Look> = {
  creature: {
    frame: ["#6d5a3c", "#4a3c28", "#382c1d"],
    line: "#d9b878",
    word: "#ecd9a2",
    width: 34,
    metal: 0.9,
  },
  spell: {
    frame: ["#5b6b8c", "#3a4763", "#2a3349"],
    line: "#a9bfe8",
    word: "#dbe5fa",
    width: 34,
    metal: 0.9,
  },
  holding: {
    frame: ["#5d584c", "#45413a", "#33302a"],
    line: "#c3b99f",
    word: "#ebe4d3",
    width: 42,
    metal: 0.06,
  },
  legendary: {
    frame: ["#6b4a1c", "#4b3212", "#35230c"],
    line: "#f7cf7c",
    word: "#fff2c8",
    width: 50,
    metal: 0.95,
  },
};

const round = (ctx: Ink, inset: number, radius: number) => {
  ctx.beginPath();
  ctx.roundRect(inset, inset, W - 2 * inset, H - 2 * inset, radius);
};
/** Lays a line along the whole frame. */
function hoop(
  ink: Ink,
  relief: Ink,
  inset: number,
  radius: number,
  width: number,
  colour: string,
  made: string,
) {
  for (const [ctx, style] of [
    [ink, colour],
    [relief, made],
  ] as const) {
    round(ctx, inset, radius);
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.stroke();
  }
}

/** Two strands wound around each other from (0, 0) along x, as carved into the posts of a hall. */
function braid(ink: Ink, relief: Ink, length: number, reach: number) {
  const turns = Math.max(3, Math.round(length / 46) | 1),
    pitch = length / turns,
    strand = (side: number, from: number, to: number) => {
      const path = new Path2D();
      for (let s = from; s <= to + 0.01; s += pitch / 9)
        path[s === from ? "moveTo" : "lineTo"](s, side * reach * Math.sin((s / pitch) * Math.PI));
      return path;
    },
    lay = (path: Path2D) => {
      for (const [width, colour, made] of [
        [13, "#1d1206", stuff(0.3, 0.6, 0.3)],
        [8.5, "#d69a3f", stuff(0.7, 1, 0.72)],
        [4, "#ffd98c", stuff(0.92, 1, 0.85)],
      ] as const) {
        ink.lineWidth = relief.lineWidth = width;
        ink.strokeStyle = colour;
        relief.strokeStyle = made;
        ink.stroke(path);
        relief.stroke(path);
      }
    };
  lay(strand(1, 0, length));
  lay(strand(-1, 0, length));
  // Every other crossing the first strand comes up again.
  for (let i = 1; i < turns; i += 2) lay(strand(1, (i - 0.42) * pitch, (i + 0.42) * pitch));
}
function along(ink: Ink, relief: Ink, x: number, y: number, turn: number, draw: () => void) {
  for (const ctx of [ink, relief]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
  }
  draw();
  ink.restore();
  relief.restore();
}

/** A stone in its setting. */
function gem(
  ink: Ink,
  relief: Ink,
  x: number,
  y: number,
  r: number,
  colour: string,
  setting: string,
) {
  const disc = (ctx: Ink, radius: number, style: string | CanvasGradient) => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = style;
    ctx.fill();
  };
  disc(ink, r * 1.62, "#120c06");
  disc(relief, r * 1.62, stuff(0.35, 0.5, 0.3));
  disc(ink, r * 1.42, setting);
  disc(relief, r * 1.42, stuff(0.86, 1, 0.8));
  disc(ink, r * 1.06, "#0b0705");
  disc(relief, r * 1.06, stuff(0.42, 0.3, 0.5));
  const glow = ink.createRadialGradient(x + r * 0.25, y + r * 0.35, 0, x, y, r);
  glow.addColorStop(0, tone(colour, 1.35));
  glow.addColorStop(0.55, colour);
  glow.addColorStop(1, tone(colour, 0.34));
  disc(ink, r, glow);
  const dome = relief.createRadialGradient(x, y, 0, x, y, r);
  dome.addColorStop(0, stuff(1, 0.42, 1));
  dome.addColorStop(0.7, stuff(0.84, 0.42, 1));
  dome.addColorStop(1, stuff(0.45, 0.42, 1));
  disc(relief, r, dome);
}

function channels(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** A colour made lighter or darker. */
const tone = (hex: string, by: number) =>
  `rgb(${channels(hex)
    .map((c) => Math.round(Math.min(255, c * by)))
    .join(",")})`;
const clear = (hex: string, alpha: number) => `rgba(${channels(hex).join(",")},${alpha})`;

function frame(ink: Ink, relief: Ink, look: Look, card: CardDefinition, tint: string) {
  const { width: w } = look,
    ring = (ctx: Ink, style: string | CanvasGradient) => {
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.roundRect(w, w, W - 2 * w, H - 2 * w, 15);
      ctx.fillStyle = style;
      ctx.fill("evenodd");
    },
    body = ink.createLinearGradient(0, 0, W * 0.8, H);
  body.addColorStop(0, look.frame[0]);
  body.addColorStop(0.5, look.frame[1]);
  body.addColorStop(1, look.frame[2]);
  ring(ink, body);
  ring(relief, stuff(0.62, look.metal, look.metal > 0.5 ? 0.5 : 0.12));
  if (card.type === "holding" && !card.legendary) {
    // Dressed stone: chips and the marks of the chisel.
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const ctx of [ink, relief]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.roundRect(w, w, W - 2 * w, H - 2 * w, 15);
      ctx.clip("evenodd");
    }
    for (let i = 0; i < 900; i++) {
      const edge = next() * 4,
        s = next(),
        o = next() * w,
        x = edge < 1 ? s * W : edge < 2 ? W - o : edge < 3 ? s * W : o,
        y = edge < 1 ? o : edge < 2 ? s * H : edge < 3 ? H - o : s * H,
        r = 1.5 + next() * 5,
        up = next() > 0.5;
      ink.fillStyle = up ? "rgba(214,205,180,.10)" : "rgba(8,7,6,.20)";
      relief.fillStyle = stuff(up ? 0.72 : 0.5, 0.05, 0.14);
      for (const ctx of [ink, relief]) {
        ctx.beginPath();
        ctx.ellipse(x, y, r * 1.7, r, next() * 0.3, 0, 7);
        ctx.fill();
      }
    }
    ink.restore();
    relief.restore();
  }
  hoop(ink, relief, 2, 38, 6, tone(look.frame[2], 0.6), stuff(0.3, look.metal, 0.4));
  hoop(ink, relief, 8, 32, 4, look.line, stuff(0.86, 1, 0.78));
  if (card.legendary) {
    const run = 92,
      mid = w / 2 + 1.5;
    along(ink, relief, run, mid, 0, () => braid(ink, relief, W - 2 * run, 9));
    along(ink, relief, run, H - mid, 0, () => braid(ink, relief, W - 2 * run, 9));
    along(ink, relief, mid, run, Math.PI / 2, () => braid(ink, relief, H - 2 * run, 9));
    along(ink, relief, W - mid, run, Math.PI / 2, () => braid(ink, relief, H - 2 * run, 9));
  } else
    hoop(ink, relief, w * 0.54, 24, 5, tone(look.frame[2], 0.62), stuff(0.42, look.metal, 0.4));
  // The lip the painting lies behind.
  hoop(ink, relief, w - 4, 19, 10, tone(look.frame[2], 0.55), stuff(0.4, look.metal, 0.5));
  hoop(ink, relief, w - 4, 19, 6, look.line, stuff(0.9, 1, 0.86));
  hoop(ink, relief, w - 4, 19, 2, tone(look.line, 1.18), stuff(1, 1, 0.92));

  // The corners tell how rare the card is.
  if (!card.legendary && card.rarity === "common") return;
  const at = card.legendary ? 46 : 33,
    silver = card.legendary ? "#ffd98c" : card.type === "spell" ? "#dfe9fb" : "#ead9b0";
  for (const [x, y, sx, sy] of [
    [0, 0, 1, 1],
    [W, 0, -1, 1],
    [0, H, 1, -1],
    [W, H, -1, -1],
  ]) {
    for (const [ctx, fill, line] of [
      [ink, look.frame[1], look.line],
      [relief, stuff(0.7, 1, 0.55), stuff(0.92, 1, 0.8)],
    ] as const) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sx, sy);
      const size = card.legendary ? 104 : 74;
      ctx.beginPath();
      ctx.moveTo(6, size);
      ctx.quadraticCurveTo(size * 0.72, size * 0.86, size * 0.72, size * 0.72);
      ctx.quadraticCurveTo(size * 0.86, size * 0.72, size, 6);
      ctx.lineTo(34, 6);
      ctx.quadraticCurveTo(6, 6, 6, 34);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.lineJoin = "round";
      ctx.strokeStyle = line;
      ctx.stroke();
      ctx.restore();
    }
    gem(
      ink,
      relief,
      x + sx * at,
      y + sy * at,
      card.legendary ? 19 : 11,
      card.legendary ? tint : "#aeb9c6",
      silver,
    );
  }
}

/** Letters set one by one, so that their distance is the same in every browser. */
function spaced(ctx: Ink, text: string, x: number, y: number, gap: number) {
  for (const letter of text) {
    ctx.fillText(letter, x, y);
    x += ctx.measureText(letter).width + gap;
  }
}
const lengthOf = (ctx: Ink, text: string, gap: number) =>
  [...text].reduce((sum, letter) => sum + ctx.measureText(letter).width + gap, -gap);

function icon(
  ink: Ink,
  relief: Ink,
  x: number,
  y: number,
  size: number,
  shape: Shape,
  colour: string,
  made = stuff(0.86, 0.55, 0.6),
) {
  for (const [ctx, style] of [
    [ink, colour],
    [relief, made],
  ] as const) {
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.fillStyle = ctx.strokeStyle = style;
    if (shape.line) {
      ctx.lineWidth = shape.line;
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.stroke(shape.path);
    } else ctx.fill(shape.path, "evenodd");
    ctx.restore();
  }
}
/** Raised lettering with soft shoulders. */
function letters(
  ink: Ink,
  relief: Ink,
  text: string,
  x: number,
  y: number,
  colour: string | CanvasGradient,
  made: [height: number, metal: number, polish: number],
) {
  relief.lineJoin = ink.lineJoin = "round";
  for (const [width, share] of [
    [7, 0.3],
    [4, 0.62],
  ]) {
    relief.lineWidth = width;
    relief.strokeStyle = stuff(0.5 + (made[0] - 0.5) * share, made[1] * share, made[2]);
    relief.strokeText(text, x, y);
  }
  relief.fillStyle = stuff(...made);
  relief.fillText(text, x, y);
  ink.fillStyle = colour;
  ink.fillText(text, x, y);
}

/** The cost: one struck coin for each energy. */
function coins(ink: Ink, relief: Ink, card: CardDefinition, look: Look) {
  const list: { faction?: string; amount?: number }[] = [];
  for (const [faction, amount] of Object.entries(card.cost.factions))
    for (let i = 0; i < amount; i++) list.push({ faction });
  if (card.cost.generic > 0) list.push({ amount: card.cost.generic });
  const r = 76,
    x = W - look.width - 26 - r;
  let y = look.width + 30 + r;
  for (const { faction, amount } of list) {
    const colour = faction ? factionInfo[faction as EnergyType].color : look.word,
      disc = (ctx: Ink, radius: number, style: string | CanvasGradient) => {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fillStyle = style;
        ctx.fill();
      };
    // Its shadow on the painting.
    const under = ink.createRadialGradient(x + 5, y + 10, r * 0.8, x + 5, y + 10, r * 1.24);
    under.addColorStop(0, "rgba(0,0,0,.8)");
    under.addColorStop(1, "rgba(0,0,0,0)");
    ink.beginPath();
    ink.arc(x + 5, y + 10, r * 1.24, 0, Math.PI * 2);
    ink.fillStyle = under;
    ink.fill();
    const rim = faction ? tone(mixed(colour, "#d9b878", 0.62), 1) : look.line;
    disc(ink, r, tone(look.frame[2], 0.5));
    disc(relief, r, stuff(0.45, 1, 0.5));
    disc(ink, r - 3, rim);
    disc(relief, r - 3, stuff(0.9, 1, 0.8));
    disc(ink, r - 12, tone(look.frame[2], 0.42));
    disc(relief, r - 12, stuff(0.55, 0.9, 0.4));
    const field = ink.createRadialGradient(x - 16, y - 22, 4, x, y, r - 15);
    field.addColorStop(0, faction ? tone(mixed(colour, "#17130e", 0.72), 1) : "#2c2619");
    field.addColorStop(1, "#0d0b08");
    disc(ink, r - 15, field);
    disc(relief, r - 15, stuff(0.62, 0.35, 0.5));
    // Pearls around the edge, as on old coins.
    for (const [ctx, style] of [
      [ink, tone(look.frame[2], 0.8)],
      [relief, stuff(0.7, 1, 0.5)],
    ] as const) {
      ctx.fillStyle = style;
      ctx.beginPath();
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        ctx.moveTo(x + Math.cos(a) * (r - 7.5) + 2.4, y + Math.sin(a) * (r - 7.5));
        ctx.arc(x + Math.cos(a) * (r - 7.5), y + Math.sin(a) * (r - 7.5), 2.4, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    if (faction) icon(ink, relief, x, y, 88, { path: emblem(faction) }, tone(colour, 1.12));
    else {
      for (const ctx of [ink, relief]) {
        ctx.font = "700 92px 'Source Serif 4', Georgia, serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
      }
      letters(ink, relief, String(amount), x, y + 31, look.word, [0.9, 0.3, 0.6]);
    }
    y += r * 2 + 14;
  }
}
function mixed(a: string, b: string, share: number) {
  const one = channels(a),
    two = channels(b);
  return `#${one
    .map((c, i) =>
      Math.round(c + (two[i] - c) * share)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

export type FaceWords = { name: string; line: string; or: string };

/** Paints a whole face. `card` is as printed; `stats` stand in for its numbers while it is in play. */
export function paintFace(
  ink: Ink,
  relief: Ink,
  width: number,
  card: CardDefinition,
  words: FaceWords,
  stats?: { attack: number; defense: number },
) {
  const kind = card.legendary ? "legendary" : card.type,
    look = looks[kind],
    faction = card.factions.find((f) => f !== "neutral") ?? card.factions[0],
    tint = factionInfo[faction]?.color ?? look.line,
    spell = card.type === "spell";
  for (const ctx of [ink, relief]) {
    ctx.setTransform(width / W, 0, 0, width / W, 0, 0);
    ctx.textBaseline = "alphabetic";
  }
  relief.fillStyle = stuff(0.5, 0, 0.5);
  relief.fillRect(0, 0, W, H);

  // The painting sinks into shade where the words stand.
  const shade = ink.createLinearGradient(0, H * 0.46, 0, H),
    night = spell ? "#070a14" : "#080706";
  shade.addColorStop(0, clear(night, 0));
  shade.addColorStop(0.34, clear(night, spell ? 0.55 : 0.46));
  shade.addColorStop(0.62, clear(night, 0.87));
  shade.addColorStop(1, clear(night, 0.97));
  ink.fillStyle = shade;
  ink.fillRect(0, H * 0.46, W, H * 0.54);
  const glow = ink.createRadialGradient(W / 2, H * 1.04, 0, W / 2, H * 1.04, W * 0.62);
  glow.addColorStop(0, clear(tint, spell ? 0.34 : 0.42));
  glow.addColorStop(1, clear(tint, 0));
  ink.fillStyle = glow;
  ink.fillRect(0, H * 0.5, W, H * 0.5);

  const plate = { x: 64, y: H - 214, w: W - 128, h: 142 };
  // The line below the name.
  const typeY = plate.y - 40 + (spell ? 62 : 0),
    nameY = typeY - 66;
  const type = "600 47px 'Source Serif 4', Georgia, serif",
    text = words.line.toUpperCase();
  for (const ctx of [ink, relief]) ctx.textAlign = "left";
  let size = 47,
    gap = 5.2;
  ink.font = type;
  const room = W - 2 * look.width - 120;
  if (lengthOf(ink, text, gap) > room) {
    const share = room / lengthOf(ink, text, gap);
    size *= share;
    gap *= share;
  }
  ink.font = relief.font = `600 ${size.toFixed(1)}px 'Source Serif 4', Georgia, serif`;
  const long = lengthOf(ink, text, gap),
    left = (W - long) / 2;
  ink.shadowColor = "rgba(0,0,0,.85)";
  ink.shadowBlur = 10 * (width / W);
  ink.fillStyle = look.word;
  spaced(ink, text, left, typeY, gap);
  ink.shadowColor = "transparent";
  relief.fillStyle = stuff(0.62, 0.1, 0.5);
  spaced(relief, text, left, typeY, gap);
  // Rules left and right of it.
  for (const side of [-1, 1]) {
    const from = W / 2 + side * (long / 2 + 26),
      to = W / 2 + side * (W / 2 - look.width - 34);
    if ((to - from) * side < 26) continue;
    const line = ink.createLinearGradient(from, 0, to, 0);
    line.addColorStop(0, mixed(tint, look.line, 0.45));
    line.addColorStop(1, clear(mixed(tint, look.line, 0.45), 0));
    ink.fillStyle = line;
    ink.fillRect(Math.min(from, to), typeY - size * 0.36, Math.abs(to - from), 3.4);
    relief.fillStyle = stuff(0.72, 0.6, 0.6);
    relief.fillRect(Math.min(from, to), typeY - size * 0.36, Math.abs(to - from) * 0.6, 3.4);
  }

  // The name.
  const serif = (px: number) => `600 ${px.toFixed(1)}px 'Cormorant Garamond', Georgia, serif`,
    most = W - 2 * look.width - 60;
  let big = 112;
  ink.font = serif(big);
  const wide = ink.measureText(words.name).width;
  if (wide > most) big *= most / wide;
  for (const ctx of [ink, relief]) {
    ctx.font = serif(big);
    ctx.textAlign = "center";
  }
  ink.shadowColor = spell ? "rgba(40,66,140,.9)" : "rgba(0,0,0,.95)";
  ink.shadowBlur = 30 * (width / W);
  ink.fillStyle = "#000";
  ink.fillText(words.name, W / 2, nameY + 3);
  ink.shadowBlur = 8 * (width / W);
  ink.fillText(words.name, W / 2, nameY + 4);
  ink.shadowColor = "transparent";
  let leaf: string | CanvasGradient = spell ? "#eef3ff" : "#fff3da";
  if (card.legendary) {
    leaf = ink.createLinearGradient(0, nameY - big * 0.7, 0, nameY + big * 0.12);
    leaf.addColorStop(0, "#fff6d8");
    leaf.addColorStop(0.55, "#fbdc93");
    leaf.addColorStop(1, "#eec06a");
  }
  letters(
    ink,
    relief,
    words.name,
    W / 2,
    nameY,
    leaf,
    card.legendary ? [0.95, 0.34, 0.8] : [0.86, 0.04, 0.6],
  );

  if (!spell) numbers(ink, relief, card, words, look, tint, plate, stats);
  frame(ink, relief, look, card, tint);
  coins(ink, relief, card, look);
}

/** The metal plate with attack, defense and energy. */
function numbers(
  ink: Ink,
  relief: Ink,
  card: CardDefinition,
  words: FaceWords,
  look: Look,
  tint: string,
  { x, y, w, h }: { x: number; y: number; w: number; h: number },
  stats?: { attack: number; defense: number },
) {
  const both = (draw: (ctx: Ink) => void, colour: string | CanvasGradient, made: string) => {
      ink.fillStyle = ink.strokeStyle = colour;
      relief.fillStyle = relief.strokeStyle = made;
      draw(ink);
      draw(relief);
    },
    slab = (inset: number) => (ctx: Ink) => {
      ctx.beginPath();
      ctx.roundRect(x + inset, y + inset, w - 2 * inset, h - 2 * inset, 13);
      ctx.fill();
    },
    line = (inset: number, width: number) => (ctx: Ink) => {
      ctx.beginPath();
      ctx.roundRect(x + inset, y + inset, w - 2 * inset, h - 2 * inset, 13);
      ctx.lineWidth = width;
      ctx.stroke();
    };
  ink.shadowColor = "rgba(0,0,0,.8)";
  ink.shadowBlur = 26 * (ink.getTransform().a || 1);
  both(slab(0), "#0b0907", stuff(0.5, 0.2, 0.4));
  ink.shadowColor = "transparent";
  const metal = ink.createLinearGradient(0, y, 0, y + h);
  metal.addColorStop(0, card.legendary ? "#33270f" : "#26221a");
  metal.addColorStop(1, "#0f0d0a");
  both(slab(4), metal, stuff(0.5, 0.22, 0.55));
  both(line(4, 9), tone(look.frame[2], 0.6), stuff(0.42, 0.9, 0.5));
  both(line(4, 5), look.line, stuff(0.88, 1, 0.8));
  // Enamel in the colour of the faction along its foot.
  both(
    (ctx) => {
      ctx.beginPath();
      ctx.roundRect(x + 14, y + h - 19, w - 28, 8, 4);
      ctx.fill();
    },
    tint,
    stuff(0.74, 0.2, 0.95),
  );

  const middle = y + h / 2 - 3,
    base = middle + 36;
  for (const ctx of [ink, relief]) {
    ctx.font = "700 104px 'Source Serif 4', Georgia, serif";
    ctx.textAlign = "left";
  }
  const attack = String(stats?.attack ?? card.stats!.attack),
    defense = String(stats?.defense ?? card.stats!.defense),
    creature = card.type === "creature",
    first = ink.measureText(attack).width,
    second = ink.measureText(defense).width;
  let at = creature ? x + 34 : W / 2 - (76 * 2 + 14 * 2 + first + second + 64) / 2;
  icon(ink, relief, at + 35, middle, 70, icons().attack, tone(look.line, 1.05));
  at += 84;
  letters(ink, relief, attack, at, base, look.word, [0.92, 0.2, 0.7]);
  at += first + 62;
  icon(ink, relief, at + 33, middle, 68, icons().defense, "#a9a59b");
  at += 80;
  letters(ink, relief, defense, at, base, "#d8d4c9", [0.92, 0.2, 0.7]);
  if (!creature || !card.stats!.energyOutputs.length) return;

  // Energy stands at the right, so it is measured first.
  type Piece = { width: number; draw: (x: number) => void };
  const pieces: Piece[] = [];
  card.stats!.energyOutputs.forEach((pool: Pool, i: number) => {
    if (i) {
      ink.font = "italic 400 44px 'Source Serif 4', Georgia, serif";
      const or = ink.measureText(words.or).width;
      pieces.push({
        width: or + 24,
        draw(px) {
          ink.font = "italic 400 44px 'Source Serif 4', Georgia, serif";
          ink.fillStyle = "#cfc8b6";
          ink.fillText(words.or, px + 4, middle + 14);
        },
      });
    }
    for (const [faction, amount] of Object.entries(pool)) {
      if (!amount) continue;
      const number = "700 104px 'Source Serif 4', Georgia, serif",
        colour = factionInfo[faction as EnergyType].color;
      ink.font = number;
      const long = ink.measureText(String(amount)).width;
      pieces.push({
        width: 78 + long + 20,
        draw(px) {
          icon(
            ink,
            relief,
            px + 34,
            middle,
            66,
            faction === "neutral" ? icons().any : { path: emblem(faction) },
            tone(colour, 1.1),
          );
          ink.font = relief.font = number;
          letters(ink, relief, String(amount), px + 76, base, "#f4ecd8", [0.92, 0.2, 0.7]);
        },
      });
    }
  });
  const total = pieces.reduce((sum, piece) => sum + piece.width, 0),
    space = x + w - 26 - (at + second + 30),
    share = Math.min(1, space / total);
  for (const ctx of [ink, relief]) {
    ctx.save();
    ctx.translate(x + w - 22 - total * share, middle);
    ctx.scale(share, share);
    ctx.translate(0, -middle);
  }
  let px = 0;
  for (const piece of pieces) {
    piece.draw(px);
    px += piece.width;
  }
  ink.restore();
  relief.restore();
}
