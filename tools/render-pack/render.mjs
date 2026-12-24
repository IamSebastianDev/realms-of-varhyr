// The booster as a still picture, taken from the store's own 3D scene: assets/boosters/store-pack.webp.
// It stands in the match summary, and in the store where nothing can be drawn in 3D. Take it again after any change to the
// pack model or its artwork: start the web app (npm run dev -w @realms/web), then
//   node tools/render-pack/render.mjs http://localhost:5173/
import { chromium } from "playwright";
import sharp from "sharp";

const url = process.argv[2] ?? "http://localhost:5173/",
  out = new URL("../../assets/boosters/store-pack.webp", import.meta.url).pathname;
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"],
});
const page = await browser.newPage({
  viewport: { width: 1600, height: 900 },
  deviceScaleFactor: 2,
  // Without motion the pack stands still, turned a little to the side.
  reducedMotion: "reduce",
});
// Past the welcome for new players.
await page.addInitScript(() => {
  localStorage.setItem("varhyr-account-v1", "1");
  localStorage.setItem("varhir-tutorial-v1", "skipped");
});
await page.goto(url);
const press = (label) =>
  page.waitForFunction(
    (label) => {
      if (document.querySelector(".loading-screen:not([data-phase=leaving])")) return false;
      const button = [...document.querySelectorAll("button")].find((b) =>
        b.textContent.trim().startsWith(label),
      );
      button?.click();
      return !!button;
    },
    label,
    { polling: 300 },
  );
await press("Enter the realm");
await press("Store");
await page.waitForSelector(".store-pack-view canvas");
await page.waitForTimeout(3500);
// Only the pack stays, on nothing.
await page.addStyleTag({
  content: `*, *::before, *::after { background: none !important; box-shadow: none !important; border-color: transparent !important; }
    body * { visibility: hidden !important; } .store-pack-view canvas { visibility: visible !important; }`,
});
const box = await page.locator(".store-pack-view canvas").boundingBox(),
  wide = box.height * 0.75;
const shot = await page.screenshot({
  omitBackground: true,
  clip: { x: box.x + (box.width - wide) / 2, y: box.y, width: wide, height: box.height },
});
await browser.close();
const info = await sharp(await sharp(shot).trim({ threshold: 4 }).toBuffer())
  .resize({ height: 900, withoutEnlargement: true })
  .extend({ top: 6, bottom: 6, left: 6, right: 6, background: "#0000" })
  .webp({ quality: 88, alphaQuality: 90 })
  .toFile(out);
console.log(`${out}: ${info.width}x${info.height}, ${Math.round(info.size / 1024)} KB`);
