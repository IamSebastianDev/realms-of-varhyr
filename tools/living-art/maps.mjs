// Writes public/art/menu/<card>.webp – see README.md
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import sharp from "sharp";

const repo = resolve(import.meta.dirname, "../.."),
  H = 760;
/** Shapes: [value, blur, "x,y x,y …"]; a value of two numbers runs from the top of the shape to its bottom. */
const paintings = {
  "tower-of-the-first-morning": {
    figure: [0.4, 0.62],
    near: [
      [[0, 0.24], 30, "0,190 519,190 519,760 0,760"],
      ["figure"],
      [
        0.88,
        5,
        "0,142 78,92 80,130 48,380 44,450 112,440 122,560 146,640 170,652 240,604 305,590 306,700 420,722 432,592 482,606 482,760 0,760",
      ],
    ],
    cloth: [
      [0.9, 7, "0,160 66,140 40,372 0,392"],
      [0.5, 4, "350,110 379,110 379,262 350,262"],
      [0.5, 4, "414,212 434,212 436,300 416,300"],
      [1, 4, "250,486 288,490 284,586 250,580"],
      [1, 4, "442,620 476,626 474,716 444,716"],
      [1, 3, "258,256 292,262 288,286 258,280"],
      [1, 3, "464,260 519,280 519,296 466,284"],
    ],
    mist: [
      [0.4, 40, "20,10 300,10 300,190 20,190"],
      [0.9, 24, "120,470 250,560 250,640 130,630"],
      [0.9, 24, "300,560 519,540 519,740 320,720"],
    ],
    clear: 0.85,
  },
  "merchant-of-tris-vale": {
    figure: [0.5, 0.62],
    near: [
      [[0, 0.3], 30, "0,120 519,120 519,560 0,560"],
      [0.38, 8, "0,0 240,0 240,32 212,90 104,170 96,280 0,340"],
      [0.3, 6, "222,28 302,28 302,262 224,262"],
      ["figure"],
      [[0.66, 1], 12, "0,388 108,392 190,462 290,540 440,566 519,690 519,760 0,760"],
      [0.96, 8, "519,286 488,390 424,600 430,644 519,690"],
    ],
    cloth: [
      [0.8, 9, "228,40 300,40 298,258 232,258"],
      [0.25, 10, "322,600 460,600 462,760 330,760"],
    ],
    mist: [[0.5, 30, "310,0 519,0 519,120 340,130"]],
    clear: 1,
  },
  "the-lonely-wanderer": {
    figure: [0.62, 0.72],
    near: [
      [[0, 0.3], 30, "0,130 507,130 507,640 0,640"],
      [0.36, 8, "0,0 112,0 160,24 158,168 112,190 104,300 60,420 0,440"],
      [[0.5, 1], 16, "0,400 92,404 150,560 300,650 420,636 507,650 507,760 0,760"],
      ["figure"],
    ],
    cloth: [[1, 26, "330,390 460,430 470,600 330,560"]],
    clothOnFigure: true,
    mist: [
      [0.9, 34, "300,200 507,150 507,620 330,640"],
      [0.45, 40, "120,0 507,0 507,120 160,120"],
    ],
    clear: 1,
  },
};

const work = mkdtempSync(join(tmpdir(), "living-art-"));
const lift = join(work, "lift");
execFileSync("swiftc", ["-O", "-o", lift, join(import.meta.dirname, "lift.swift")]);

const grey = async (input, W) =>
  new Uint8Array(
    await sharp(input)
      .resize(W, H, { fit: "fill" })
      .removeAlpha()
      .toColourspace("b-w")
      .raw()
      .toBuffer(),
  );
/** Shapes that touch the border go on beyond it, so that their soft edge does not. */
const beyond = (points, W) =>
  points
    .split(" ")
    .map((point) => {
      const [x, y] = point.split(",").map(Number);
      return [x <= 0 ? -120 : x >= W - 1 ? W + 120 : x, y >= H ? H + 120 : y];
    })
    .join(" ");
const shape = (points, blur, W) =>
  grey(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${blur}"/></filter><rect width="100%" height="100%" fill="black"/><polygon points="${beyond(points, W)}" fill="white" filter="url(#b)"/></svg>`,
    ),
    W,
  );
const ramp = (value, y, top, bottom) =>
  Array.isArray(value)
    ? value[0] + (value[1] - value[0]) * Math.min(1, Math.max(0, (y - top) / (bottom - top)))
    : value;

for (const [id, art] of Object.entries(paintings)) {
  const source = join(repo, "assets/cards", id, "data.png"),
    cut = join(work, `${id}.png`);
  execFileSync(lift, [source, cut]);
  const size = await sharp(source).metadata(),
    W = Math.round((size.width / size.height) * H);
  const figure = await grey(
    await sharp(cut).resize(W, H).blur(3).linear(2.4, 0).png().toBuffer(),
    W,
  );
  const near = new Float32Array(W * H),
    cloth = new Float32Array(W * H),
    mist = new Float32Array(W * H);
  const lay = async (target, [value, blur, points]) => {
    const mask = value === "figure" ? figure : await shape(points, blur, W),
      ys = points?.split(" ").map((p) => +p.split(",")[1]) ?? [60, H];
    for (let i = 0; i < target.length; i++) {
      const v = ramp(
        value === "figure" ? art.figure : value,
        Math.floor(i / W),
        Math.min(...ys),
        Math.max(...ys),
      );
      target[i] += (v - target[i]) * (mask[i] / 255);
    }
  };
  for (const layer of art.near) await lay(near, layer);
  for (const layer of art.cloth) await lay(cloth, layer);
  for (const layer of art.mist) await lay(mist, layer);
  const out = Buffer.alloc(W * H * 3);
  for (let i = 0; i < near.length; i++) {
    const f = figure[i] / 255;
    out[i * 3] = near[i] * 255;
    out[i * 3 + 1] = cloth[i] * (art.clothOnFigure ? f : 1) * 255;
    // The figure stands in front of the mist, and what is close is never carried away by it.
    out[i * 3 + 2] = mist[i] * (1 - f * art.clear) * (near[i] > 0.7 ? 0 : 1) * 255;
  }
  const file = join(repo, "public/art/menu", `${id}.webp`);
  const info = await sharp(out, { raw: { width: W, height: H, channels: 3 } })
    .webp({ quality: 88, smartSubsample: true })
    .toFile(file);
  console.log(id, `${W}×${H}`, `${Math.round(info.size / 1024)} KB`);
}
rmSync(work, { recursive: true });
