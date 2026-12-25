// Seattle's landmarks: original shapes, drawn from OpenStreetMap, public aerial photos and openly licensed photos.
// Run with: node site/scripts/art/seattle.mjs OUT_FOLDER
// Then put it on the map with npm run landmark. The command is printed.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { cross, glb, mix, plus, shape, sub, unit } from "./tools.mjs";

const { PI, sin, sqrt, abs, max, min, SQRT1_2 } = Math;

// ---- The five arches of the Pacific Science Center ----
// Each is an open tower on four legs, under a vault of thin ribs, and stands over one of five square terraces in the pool.
// Where they stand: the terraces in the USDA aerial photo, corrected by fitting two photos from 1962 and 1963 on Wikimedia Commons. Good to about 2 m. The same fit gives a height of about 31 m.
// In both photos a corner of each tower points north, so they stand diagonally to the halls. The size of the ribs is estimated from photos.
const SPOT = [47.61971, -122.35161];
/** Meters east and north of SPOT, from north to south. */
export const TOWERS = [[5.3, 19.5], [12.8, 6.9], [-0.1, 0.1], [-12.3, -5.4], [-5.6, -18.4]];
const HEIGHT = 30.5, SPRING = 17.5, HALF = 4.4, FACE = 28, WHITE = "paint #f4f2ec", NET = "paint #ecebe6";

/** How high the curve of one side of a tower is, from its middle (0) to a leg (1). */
const side = (t) => SPRING + (FACE - SPRING) * sqrt(max(0, 1 - t * t));
/** The same for the ribs that cross from leg to leg. They meet in a point. */
const cross2 = (t) => { const e = 0.16, k = (v) => sqrt(max(0, 1 - ((v + e) / (1 + e)) ** 2)); return SPRING + ((HEIGHT - 0.2 - SPRING) * k(t)) / k(0); };
/** The vault between them. x and y run from -1 to 1. */
const vault = (x, y) => { const m = max(abs(x), abs(y)), n = min(abs(x), abs(y)); return n > 0.999 ? SPRING : mix(cross2(n), side(n), (m - n) / (1 - n)); };

/** A rib with a square section along a path. `flat` points across it. */
function rib(s, m, path, flat, wide, deep) {
  const rings = path.map((p, i) => { const t = unit(sub(path[min(i + 1, path.length - 1)], path[max(i - 1, 0)])), out = unit(cross(flat, t)); return [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([a, b]) => plus(plus(p, flat, (a * wide) / 2), out, (b * deep) / 2)); });
  for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; s.quad(m, rings[i][k], rings[i][n], rings[i + 1][n], rings[i + 1][k]); }
}
/** A straight thin bar of the net. */
const bar = (s, m, a, b, w) => { const d = unit(sub(b, a)); rib(s, m, [a, b], unit(cross(d, abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), w, w); };

function tower(s, east, north) {
  // Turned by 45 degrees, so its corners point north, east, south and west.
  const at = (x, y, up) => [east + (x - y) * HALF * SQRT1_2, up, -(north + (x + y) * HALF * SQRT1_2)], on = (x, y) => at(x, y, vault(x, y) + 0.1), flat = (x, y) => unit(sub(at(x, y, 0), at(0, 0, 0)));
  const curve = 9, steps = Array.from({ length: curve + 1 }, (_, i) => sin((i / curve) * (PI / 2)));
  // Four arches, one on each side, that run down into the legs.
  for (const [a, b, c, d] of [[1, 0, 0, 1], [0, 1, -1, 0], [-1, 0, 0, -1], [0, -1, 1, 0]]) {
    const path = [[1, -1], ...[...steps].reverse().map((t) => [t, side(t)]), ...[...steps].slice(1).map((t) => [-t, side(t)]), [-1, -1]];
    rib(s, WHITE, path.map(([t, up]) => at(a + c * t, b + d * t, up)), flat(a, b), 0.34, 0.58);
  }
  // Four ribs from the legs to the point in the middle.
  for (const [x, y] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) rib(s, WHITE, [[0.94, -1], [0.94, SPRING], ...[0.93, 0.85, 0.72, 0.55, 0.36, 0.18, 0].map((t) => [t, cross2(t)])].map(([t, up]) => at(x * t, y * t, up)), flat(x, -y), 0.42, 0.5);
  // The net of thin ribs: six squares each way, each crossed once.
  for (const k of [-2, -1, 0, 1, 2]) for (let i = -3; i < 3; i++) { bar(s, NET, on(k / 3, i / 3), on(k / 3, (i + 1) / 3), 0.2); bar(s, NET, on(i / 3, k / 3), on((i + 1) / 3, k / 3), 0.2); }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) bar(s, NET, on((x * (i + 1)) / 3, (y * j) / 3), on((x * i) / 3, (y * (j + 1)) / 3), 0.2);
}

export function arches() { const s = shape(); for (const [e, n] of TOWERS) tower(s, e, n); return s; }

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const out = process.argv[2] ?? "models";
  mkdirSync(out, { recursive: true });
  const file = join(out, "pacific-science-center-arches.glb");
  writeFileSync(file, glb(arches()));
  console.log(`npm run landmark -- places/us/seattle ${file} --building w1464047117 --at="${SPOT.join(", ")}" --name "Pacific Science Center Arches" --license MIT --source https://github.com/william-wei-zhu/opencities/blob/main/site/scripts/art/seattle.mjs`);
}
