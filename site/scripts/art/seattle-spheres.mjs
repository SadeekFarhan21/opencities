// The Amazon Spheres in Seattle: three plain glass spheres that run into each other.
// Run with: node site/scripts/art/seattle-spheres.mjs OUT_FOLDER
// Then put it on the map with npm run landmark. The command is printed.
// The building is recent (2018) and its design may be protected, so this is a simple shape on purpose: no steel frame, panes, doors, floors or plants.
// Laser scan: USGS 3DEP, King County 2021, https://s3-us-west-2.amazonaws.com/usgs-lidar-public/WA_KingCo_1_2021/ept.json
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { glb, round, shape } from "./tools.mjs";

const { PI, asin, cos, sin } = Math;
/** The middle of the largest sphere. */
const SPOT = [47.615655, -122.339501];
/** Called metal, because everything named glass is lit at random after dark, and a whole sphere of it turns into a checkerboard. */
const GLASS = "metal #b3cbc5";
/** Spheres fitted to about 4,200 points of the scan, half of them within 4 cm: meters east and north of SPOT, and the radius. Their middles are all 6.7 m above the ground there, and they end 2 m below it. */
const SPHERES = [[0, 0, 19.7], [17.48, 13.09, 15.16], [-7.49, -17.46, 12.83]], MIDDLE = 6.7, FOOT = -2;
const AROUND = 28, UP = 10;

export function spheres() {
  const s = shape(), normals = [];
  s.normals = new Map([[GLASS, normals]]);
  for (const [e, n, r] of SPHERES) {
    const low = asin((FOOT - MIDDLE) / r), rings = Array.from({ length: UP }, (_, k) => { const a = low + ((PI / 2 - low) * k) / UP; return round(r * cos(a), MIDDLE + r * sin(a), AROUND, e, -n); }), from = s.sets.get(GLASS)?.length ?? 0;
    s.skin(GLASS, rings, { cap: false });
    const top = rings.at(-1);
    top.forEach((p, i) => s.tri(GLASS, [e, MIDDLE + r, -n], p, top[(i + 1) % AROUND]));
    const p = s.sets.get(GLASS);
    for (let i = from; i < p.length; i += 3) normals.push((p[i] - e) / r, (p[i + 1] - MIDDLE) / r, (p[i + 2] + n) / r);
  }
  return s;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const out = process.argv[2] ?? "models", file = join(out, "amazon-spheres.glb"), s = spheres();
  mkdirSync(out, { recursive: true });
  writeFileSync(file, glb(s));
  console.log(`${s.sets.get(GLASS).length / 9} triangles`);
  console.log(`npm run landmark -- places/us/seattle ${file} --building w868099742 --at="${SPOT.join(", ")}" --name "Amazon Spheres" --by your-github-username --credit "OpenCities, original landmark shapes" --license MIT --source https://github.com/william-wei-zhu/opencities/blob/main/site/scripts/art/seattle-spheres.mjs`);
}
