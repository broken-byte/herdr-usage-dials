// Draws the dial art: node tools/make-gauges.mjs
//
// A mod can't draw a shape, only show a picture, so the ring is one small SVG
// per percent (arc-1.svg to arc-100.svg) over track.svg, in the mod's gauge
// folder. Each is a 270-degree dial open at the bottom, filling clockwise from
// bottom left, as on a car dashboard. Herdr tints an SVG with the text color,
// so the files carry shape only. Change the numbers here and run it again to
// restyle every dial.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BOX = 100; // the drawing's own units; main.js decides the size on screen
const RADIUS = 42;
const STROKE = 10;
const START_DEG = 135; // bottom left, measured clockwise from 3 o'clock
const SWEEP_DEG = 270;

const round = (n) => Math.round(n * 100) / 100;
const point = (deg) => {
  const rad = (deg * Math.PI) / 180;
  return `${round(BOX / 2 + RADIUS * Math.cos(rad))} ${round(BOX / 2 + RADIUS * Math.sin(rad))}`;
};

export function arc(percent) {
  const sweep = (SWEEP_DEG * percent) / 100;
  const path = `M${point(START_DEG)}A${RADIUS} ${RADIUS} 0 ${sweep > 180 ? 1 : 0} 1 ${point(START_DEG + sweep)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${BOX}" height="${BOX}" viewBox="0 0 ${BOX} ${BOX}" fill="none" stroke="currentColor" stroke-width="${STROKE}" stroke-linecap="round"><path d="${path}"/></svg>\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "mods", "usage-dials", "gauge");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "track.svg"), arc(100));
  for (let p = 1; p <= 100; p += 1) writeFileSync(join(dir, `arc-${p}.svg`), arc(p));
  console.log(`wrote track.svg and arc-1.svg to arc-100.svg in ${dir}`);
}
