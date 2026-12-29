// Renders the battlefields with Blender and packs them for the game: node build.mjs [names...] [--samples=128] [--pack]
// Needs Blender 4.1; set BLENDER to its executable if it is not in /Applications.
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import sharp from "sharp";

const here = import.meta.dirname,
  root = resolve(here, "../.."),
  blender = process.env.BLENDER ?? "/Applications/Blender.app/Contents/MacOS/Blender",
  workshop = process.env.ARENA_WORK ?? join(tmpdir(), "varhyr-battlefield"),
  live = join(root, "packages/renderer/src/arena/scenes.json"),
  args = process.argv.slice(2),
  samples = args.find((a) => a.startsWith("--samples="))?.split("=")[1] ?? "128",
  all = readdirSync(join(here, "scenes"))
    .filter((file) => file.endsWith(".py"))
    .map((file) => basename(file, ".py"))
    .toSorted(),
  named = args.filter((a) => !a.startsWith("--")),
  extras = ["rocks", "dial", "plates"],
  unknown = named.filter((name) => !extras.includes(name) && !all.includes(name));
if (unknown.length) {
  console.error(`No such battlefield: ${unknown.join(", ")}. There are: ${all.join(", ")}.`);
  process.exit(1);
}

function render(script, ...options) {
  const run = spawnSync(
      blender,
      ["-b", "--factory-startup", "-P", join(here, script), "--", ...options],
      { encoding: "utf8", maxBuffer: 1 << 28 },
    ),
    done = run.stdout?.match(/^DONE.*/m);
  if (!done) {
    const log = (run.stdout ?? "").split("\n").filter((line) => !line.startsWith("Fra:"));
    console.error(log.slice(-25).join("\n"), run.stderr ?? run.error);
    process.exit(1);
  }
  return done[0];
}

async function pack(work, out) {
  const { width } = await sharp(join(work, "ground.png")).metadata(),
    half = Math.round(width / 2);
  const save = (name, options, size, as = name) => {
    const image = sharp(join(work, `${name}.png`));
    return (size ? image.resize(size) : image)
      .webp({ effort: 6, smartSubsample: true, ...options })
      .toFile(join(out, `${as}.webp`));
  };
  await Promise.all([
    save("ground", { quality: 80 }),
    save("relief", { quality: 86 }, half),
    save("masks", { quality: 88 }, half),
    // A small copy for places that cannot show the live one, and while it loads.
    save("ground", { quality: 62 }, 1600, "still"),
  ]);
  return ["ground", "relief", "masks", "still"]
    .map((f) => `${f} ${Math.round(statSync(join(out, `${f}.webp`)).size / 1024)} kB`)
    .join(", ");
}

for (const name of named.length ? named.filter((n) => !extras.includes(n)) : all) {
  const work = join(workshop, name),
    out = join(root, "public/art/battlefield", name);
  mkdirSync(work, { recursive: true });
  mkdirSync(out, { recursive: true });
  const time = args.includes("--pack")
    ? "packed"
    : render("render.py", name, work, "--samples", samples);
  console.log(name, time, await pack(work, out));
}

// The boulders that spells throw.
if (!named.length || named.includes("rocks")) {
  const picture = join(workshop, "rocks.png");
  mkdirSync(workshop, { recursive: true });
  if (!args.includes("--pack")) render("rocks.py", picture);
  const { size } = await sharp(picture)
    .webp({ quality: 84, effort: 6 })
    .toFile(join(root, "public/art/battlefield/rocks.webp"));
  console.log("rocks", `${Math.round(size / 1024)} kB`);
}

// The turn button, as one sheet: a column for the piece itself, one for each phase's light and one for the cap's.
if (!named.length || named.includes("dial")) {
  const work = join(workshop, "dial"),
    sheet = [
      ["body", "gold-0", "gold-1", "gold-2", "gold-ready"],
      ["cap", "red-0", "red-1", "red-2", "red-ready"],
    ];
  mkdirSync(work, { recursive: true });
  if (!args.includes("--pack")) render("dial.py", work);
  const { width } = await sharp(join(work, "body.png")).metadata();
  const { size } = await sharp({
    create: { width: width * 5, height: width * 2, channels: 4, background: "#0000" },
  })
    .composite(
      sheet.flatMap((row, y) =>
        row.map((name, x) => ({
          input: join(work, `${name}.png`),
          left: x * width,
          top: y * width,
        })),
      ),
    )
    .webp({ quality: 88, alphaQuality: 90, effort: 6, smartSubsample: true })
    .toFile(join(root, "public/art/turn-dial.webp"));
  console.log("dial", `${Math.round(size / 1024)} kB`);
}

// The plates of the menus: buttons, the rim of a deck and the socket of its sign.
if (!named.length || named.includes("plates")) {
  const work = join(workshop, "plates"),
    shelf = join(root, "public/art/plates");
  mkdirSync(work, { recursive: true });
  mkdirSync(shelf, { recursive: true });
  if (!args.includes("--pack")) render("plates.py", work);
  for (const name of [
    "main",
    "second",
    "chosen",
    "danger",
    "round",
    "mark",
    "bead",
    "row",
    "panel",
    "socket",
  ]) {
    const { size } = await sharp(join(work, `${name}.png`))
      .webp({ quality: 90, alphaQuality: 95, effort: 6, smartSubsample: true })
      .toFile(join(shelf, `${name}.webp`));
    console.log(name, `${Math.round(size / 1024)} kB`);
  }
}

// What the game must know about each battlefield. A new one appears in the game once it has been rendered.
const scenes = Object.fromEntries(
  all.flatMap((name) => {
    try {
      return [[name, JSON.parse(readFileSync(join(workshop, name, "scene.json"), "utf8"))]];
    } catch {
      return [];
    }
  }),
);
let known = {};
try {
  known = JSON.parse(readFileSync(live, "utf8"));
} catch {
  /* The first build. */
}
const kept = Object.entries({ ...known, ...scenes }).filter(([name]) => all.includes(name));
writeFileSync(live, JSON.stringify(Object.fromEntries(kept.toSorted()), null, 2));
spawnSync("npx", ["oxfmt", live], { cwd: root });
