// The Amazon Spheres in Seattle: three glass spheres that run into each other.
// Puts them on the map: node site/scripts/art/seattle-spheres.mjs
// Or saves them as a .glb file: node site/scripts/art/seattle-spheres.mjs OUT_FOLDER
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";
import { checkModel, lowestOf, outlinesOf } from "../../../packages/opencities/src/check.mjs";
import { lightShape, packNear } from "../../../packages/opencities/src/builder/detail.mjs";
import { readGlb } from "../../../packages/opencities/src/builder/glb.mjs";
import { groundFrom } from "../../../packages/opencities/src/builder/bridges.mjs";
import { addToScene, saveModel } from "../../../packages/opencities/src/builder/landmark.mjs";
import { cross, dot, glb, mix, plus, shape, sub, unit } from "./tools.mjs";

const { PI, cos, sin, sqrt, abs, max, min, hypot } = Math;

// Spheres fitted to about 4,200 points of the public laser scan (USGS 3DEP, King County 2021). Half of the points are within 4 cm of them.
// Their middles are all at one height, 38.14 m above sea level, 6.7 m above the ground at SPOT. Hits on the paving below show that the glass curves back in under the widest part, as a sphere does.
/** The middle of the largest sphere, where the map's ground is 31.45 m above sea level. */
export const SPOT = [47.615655, -122.339501];
const MIDDLE = 38.14 - 31.45;
/** Meters east and north of SPOT, the radius, and how finely the lattice divides it, so its cells are about 4 m wide on all three. */
export const SPHERES = [{ e: 0, n: 0, r: 19.7, cells: 6, turn: 0.3 }, { e: 17.48, n: 13.09, r: 15.16, cells: 5, turn: 1.1 }, { e: -7.49, n: -17.46, r: 12.83, cells: 4, turn: 2 }];
const NOTES = "Drawn for OpenCities. The three spheres are fitted to about 4,200 points of the public laser scan (USGS 3DEP, King County 2021), half within 4 cm. Their places also match two photos by SounderBruce on Wikimedia Commons (2018, CC BY-SA 2.0; 2020, CC BY-SA 4.0), which guided the colors, seams, dark base and pale top floor. Bushes outside stand where the scan has them. The frame is on purpose a plain lattice of six-sided cells, not the architects' own pattern, which is their recent design. Rooms, plants inside and lighting are made up. Doors are left out.";
/** Bushes in the beds around the glass: meters east and north of SPOT, and how tall. The same scan shows them, as the photos do. */
const SHRUBS = [[-25.7, -15.7, 2.2], [-25.2, -20.7, 1.2], [-25, -22.9, 2.7], [-24.5, -17.7, 1.2], [-22.8, -24.2, 3], [-22.3, -16.2, 1.7], [-22.3, -1, 2.2], [-22.3, 10.3, 2], [-21.9, -22.1, 1.2], [-21.7, -3.4, 1.9], [-21.5, -19.2, 1.2], [-21.3, 3.2, 2], [-21.1, -25.8, 1.6], [-21, 13.5, 1.6], [-20.1, -6.4, 1.9], [-20, -1.2, 2.2], [-19.9, 1.1, 1.9], [-19.8, 7.7, 2], [-19, 14.5, 1.5], [-18.5, -25.4, 2.2], [-18.1, 9.5, 2.3], [-17.3, 17.4, 1.5], [-16.8, 13, 2.7], [-16.4, -28.1, 1.7], [-15.3, 19.4, 2.5], [-13.9, 21.2, 2.2], [-12.9, -31.4, 3], [-12.3, -29.1, 2.9], [-11.2, 21.9, 1.8], [-9.8, 19.4, 2.9], [-7.9, -32.6, 1.6], [-7.6, 18.7, 1.7], [-6.2, -31.1, 1.7], [-6.2, 20.9, 2.6], [-4.3, 19.2, 2.3], [-3.7, 21.5, 3], [-3.5, -31.1, 1.6], [-2.9, 23.7, 2.8], [0.7, 23.9, 2.8], [2.1, 25.8, 2.9], [2.4, -32.2, 2.7], [3.7, -25.2, 1.7], [6.9, 24, 1.5], [8.9, 26.8, 2.9], [9.4, -18, 1.6], [13.2, 26.7, 1.3], [15.6, -12.3, 1.8], [17.3, -8.8, 1.7], [23.7, 27, 2.8], [23.9, -1.1, 2.1], [28.7, 5.3, 1.5], [31.9, 20.1, 1.8], [35.4, 14.4, 1.5], [36.2, 6.5, 2.7]];

/** How wide the bars of the frame are, and the thin ones that divide each cell into triangles, in meters. */
const BAR = 0.3, THIN = 0.13;
/** Pale, a little green, as in the photos. The sides of the bars are greener. */
const FRAME = "paint #e4ebd8", SIDE = "paint #a9c3aa", RIB = "paint #dfe3d6", RING = "paint #40463f", SLAB = "paint #eceee2", CEILING = "lamp #b5ad9c";
/** Panes that mirror the sky stop more of the light than the ones that show the dark room behind. */
const GLASS = { clear: { stops: 0.4, low: "#26302b", high: "#7d949c" }, sky: { stops: 0.62, low: "#9cc4da", high: "#f6f9ea" } };
/** Two greens for the plants inside, and one for the beds outside. Each is a small picture of leaves. */
const LEAVES = [["#9ccc68", "#40703a"], ["#c4e07e", "#68964a"], ["#93a263", "#3a472a"]];
/** Floors in each sphere: how high above SPOT, and how far out if they stop well short of the glass. Five storeys are on the map, and their heights are estimated. The wide pale floor at the top of the largest sphere is in the photo from above. */
const FLOORS = [[[0.3], [5], [9.3, 14], [13.6, 10.5]], [[-1.6], [5], [9.3]], [[1.5], [6]]];

const json = (f) => JSON.parse(readFileSync(new URL(`../../../places/us/seattle/${f}`, import.meta.url), "utf8"));
/** The map's own ground, in meters above SPOT, so nothing floats where the street falls away. */
const ground = (() => { const { center } = json("place.json"), up = groundFrom(json("scene.json").hills), at = (e, n) => up([(SPOT[1] - center[1]) * 222640 * cos((center[0] * PI) / 180) + e * 2, (SPOT[0] - center[0]) * 222640 + n * 2]), zero = at(0, 0); return (e, n) => at(e, n) - zero; })();

const middle = (s) => [s.e, MIDDLE, -s.n];
/** The upright planes where a sphere meets the others. What is past them is inside a neighbor. */
const cuts = SPHERES.map((s) => SPHERES.filter((o) => o !== s).flatMap((o) => {
  const long = hypot(o.e - s.e, o.n - s.n), side = [(o.e - s.e) / long, 0, -(o.n - s.n) / long], far = (long * long + s.r ** 2 - o.r ** 2) / (2 * long);
  return far < s.r ? [{ side, far, at: dot(side, middle(s)) + far, r: sqrt(s.r ** 2 - far ** 2) }] : [];
}));
/** Keeps the part of a flat shape where `keep` is above 0. */
function clip(points, keep) {
  const out = [];
  points.forEach((p, i) => { const q = points[(i + 1) % points.length], a = keep(p), b = keep(q); if (a >= 0) out.push(p); if (a * b < 0) out.push(plus(p, sub(q, p), a / (a - b))); });
  return out;
}
/** Where each sphere stands on the ground, in steps around it. Null where a neighbor covers it. */
const feet = SPHERES.map((s, i) => Array.from({ length: 73 }, (_, k) => {
  const a = (k / 72) * 2 * PI, out = [cos(a), 0, -sin(a)];
  let y = 0, r = s.r;
  for (let j = 0; j < 6; j++) { y = ground(s.e + r * out[0], s.n - r * out[2]); r = sqrt(s.r ** 2 - (y - MIDDLE) ** 2); }
  return cuts[i].some((c) => dot(c.side, out) * r > c.far + 0.3) ? null : { out, y, r };
}));
/** The glass goes this far down, just into the ground at its lowest. */
const FOOT = feet.map((f) => min(...f.filter(Boolean).map((p) => p.y)) - 0.3);
const inside = (i, foot = FOOT[i]) => [(p) => p[1] - foot, ...cuts[i].map((c) => (p) => c.at - dot(c.side, p))];

/** The corners of an icosahedron, turned so no sphere shows the same side. */
function icosahedron(turn) {
  const g = (1 + sqrt(5)) / 2, v = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(unit), a = 0.55, spin = ([x, y, z]) => { const [p, q] = [x * cos(a) - y * sin(a), x * sin(a) + y * cos(a)]; return [p * cos(turn) + z * sin(turn), q, z * cos(turn) - p * sin(turn)]; };
  return { v: v.map(spin), f: [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]] };
}
/** Small triangles all over a sphere of radius 1. */
function ball(n, turn) {
  const { v, f } = icosahedron(turn), out = [];
  for (const [a, b, c] of f) { const at = (i, j) => unit(plus(plus(v[a].map((x) => x * (n - i - j)), v[b], i), v[c], j)); for (let i = 0; i < n; i++) for (let j = 0; i + j < n; j++) { out.push([at(i, j), at(i + 1, j), at(i, j + 1)]); if (i + j < n - 1) out.push([at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]); } }
  return out;
}
const key = (p) => p.map((v) => Math.round(v * 1e4)).join();
/**
 * A plain lattice of six-sided cells, with twelve five-sided ones, as on any geodesic dome.
 * The real frame is a pattern of long five-sided pieces that its architects designed, so it isn't copied here.
 */
function lattice({ cells, turn }) {
  const around = new Map();
  for (const t of ball(cells, turn)) { const mid = unit(plus(plus(t[0], t[1]), t[2])); for (const p of t) { const k = key(p); if (!around.has(k)) around.set(k, { mid: p, ring: [] }); around.get(k).ring.push(mid); } }
  // Corners in order around the middle of their cell, counterclockwise from outside.
  return [...around.values()].map(({ mid, ring }) => { const x = unit(cross([0.31, 0.9, 0.3], mid)), y = cross(mid, x), turned = (p) => Math.atan2(dot(p, y), dot(p, x)); return { mid, ring: ring.sort((p, q) => turned(p) - turned(q)) }; });
}

/** A bar on a sphere, seen from outside: its face and two sides. */
function strut(s, m, a, b, mid, wide, deep) {
  const out = (p) => unit(sub(p, mid)), d = unit(sub(b, a)), at = (p, i, j) => plus(plus(p, unit(cross(d, out(p))), i * wide / 2), out(p), -j * deep);
  s.quad(m, at(a, 1, 0), at(b, 1, 0), at(b, -1, 0), at(a, -1, 0));
  s.quad(m, at(a, -1, 0), at(b, -1, 0), at(b, -1, 1), at(a, -1, 1));
  s.quad(m, at(a, 1, 1), at(b, 1, 1), at(b, 1, 0), at(a, 1, 0));
}

export function spheres() {
  const s = shape(), normals = { [FRAME]: [], [SIDE]: [] }, glass = { clear: pictured(), sky: pictured() }, bars = [0, 1, 2].map(pictured), leaves = LEAVES.map(pictured);
  SPHERES.forEach((o, i) => {
    const mid = middle(o), keep = inside(i), out = (p) => unit(sub(p, mid)), cut = (points) => { for (const k of keep) points = clip(points, k); return points; };
    const fan = (points, each) => { for (let k = 1; k + 1 < points.length; k++) { const three = [points[0], points[k], points[k + 1]], [a, b, c] = three.map((p) => p.slice(0, 3)); if (hypot(...cross(sub(b, a), sub(c, a))) > 1e-3) each(three); } };
    const face = (m, points, normal) => fan(cut(points), (three) => { s.tri(m, ...three); normals[m].push(...three.flatMap(normal)); });
    // Each cell has its own half of the bars around it, so they meet in clean corners.
    for (const { mid: c, ring } of lattice(o)) {
      const hub = plus(mid, c, o.r), outer = ring.map((p) => plus(mid, p, o.r)), hole = outer.map((p) => plus(p, sub(hub, p), BAR / 2 / 0.87 / hypot(...sub(hub, p)))), deep = hole.map((p) => plus(p, out(p), -0.4)), many = ring.length;
      // A pane sits behind each triangle of the cell, and one picture of thin bars lies over all of them.
      const at = (p, back, u, v) => [...plus(mid, p, o.r - back), u, v], thin = bars[many === 5 ? 2 : min(i, 1)], corner = (k) => [0.5 + 0.48 * cos((k / many) * 2 * PI), 0.5 + 0.48 * sin((k / many) * 2 * PI)];
      ring.forEach((p, k) => {
        const n = (k + 1) % many, side = unit(cross(sub(hole[n], hole[k]), out(hole[k])));
        face(FRAME, [outer[k], outer[n], hole[n], hole[k]], out);
        face(SIDE, [hole[k], hole[n], deep[n], deep[k]], () => side.map((v) => -v));
        fan(cut([at(c, 0.05, 0.5, 0.5), at(p, 0.05, ...corner(k)), at(ring[n], 0.05, ...corner(n))]), (three) => for3(thin, three, out, (q) => q.slice(3), LINE));
        const look = unit(plus(plus(c, p), ring[n])), [kind, tint] = pane(look, plus(mid, look, o.r));
        fan(cut([at(c, 0.12, 0, 0), at(p, 0.12, TILES, 0), at(ring[n], 0.12, 0, TILES)]), (three) => for3(glass[kind], three, () => look, (q) => q.slice(3), tint));
      });
    }
    // A low dark wall all around, where the glass comes down.
    for (let k = 0; k < 72; k++) {
      const [a, b] = [feet[i][k], feet[i][k + 1]];
      if (!a || !b) continue;
      const p = ({ out: d, y, r }, more, up) => [mid[0] + d[0] * (r + more), y + up, mid[2] + d[2] * (r + more)];
      s.quad(RING, p(a, 0.45, -0.4), p(b, 0.45, -0.4), p(b, 0.45, 0.45), p(a, 0.45, 0.45));
      s.quad(RING, p(a, 0.45, 0.45), p(b, 0.45, 0.45), p(b, -0.3, 0.6), p(a, -0.3, 0.6));
    }
  });
  // A thick pale seam where two spheres meet. It stands out a little from the glass.
  SPHERES.forEach((o, i) => cuts[i].forEach((c) => {
    if (SPHERES.findIndex((q) => abs(dot(c.side, middle(q)) - dot(c.side, middle(o))) > 0.1 && q !== o) < i) return;
    const mid = plus(middle(o), c.side, c.far), flat = cross([0, 1, 0], c.side), n = 56, r = c.r + 0.3, at = (k) => plus(plus(mid, flat, r * sin((k / n) * 2 * PI)), [0, 1, 0], r * cos((k / n) * 2 * PI));
    for (let k = 0; k < n; k++) { const [a, b] = [at(k), at(k + 1)]; if (max(a[1] - ground(a[0], -a[2]), b[1] - ground(b[0], -b[2])) > 0) strut(s, RIB, a, b, mid, 0.75, 0.6); }
  }));
  inner(s, leaves);
  return { s: { sets: s.sets, normals: new Map(Object.entries(normals)) }, glass, bars, leaves };
}

/** The shape for far away, where glass can't be see-through: the bars, over one round green core in each sphere. A fifth of it is lit after dark, like the plants are up close. */
export function fromAfar() {
  const s = shape();
  SPHERES.forEach((o, i) => {
    const mid = middle(o), keep = inside(i);
    for (const { ring } of lattice(o)) ring.forEach((p, k) => {
      const q = ring[(k + 1) % ring.length];
      // Two cells share each bar, and one of them draws it.
      if (key(p) < key(q)) return;
      const d = unit(sub(q, p)), across = cross(d, p).map((v) => v * BAR / 2 / o.r), [a, b] = [p, q].map((v) => plus(mid, v, o.r));
      let bar = [[a, 1], [b, 1], [b, -1], [a, -1]].map(([v, e]) => plus(v, across, e * o.r));
      for (const k2 of keep) bar = clip(bar, k2);
      for (let j = 1; j + 1 < bar.length; j++) s.tri(FRAME, bar[0], bar[j], bar[j + 1]);
    });
    for (const t of ball(o.cells + 1, o.turn + 0.4)) {
      let core = t.map((v) => plus(mid, v, o.r - 0.5));
      for (const k of keep) core = clip(core, k);
      const middleOf = unit(plus(plus(t[0], t[1]), t[2])), m = middleOf[1] < 0.75 && dice(middleOf.map((v) => Math.round(v * 50))) < 0.2 ? "lamp #5d7752" : middleOf[1] < 0.3 ? "paint #55675a" : middleOf[1] < 0.65 ? "paint #7b9094" : "paint #aebdbf";
      for (let j = 1; j + 1 < core.length; j++) s.tri(m, core[0], core[j], core[j + 1]);
    }
  });
  return s;
}

/** Floors and greenery behind the glass. No open plan of the inside was found, so their places are made up, to show what kind of room it is. */
function inner(s, leaves) {
  const rand = ((a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(7);
  /** An uneven ball of leaves. */
  const bush = (x, y, z, r, m = leaves[Math.floor(rand() * 2)], low = -0.55) => {
    const bumps = new Map(), bump = (p) => { const k = key(p); if (!bumps.has(k)) bumps.set(k, 0.8 + rand() * 0.4); return bumps.get(k); }, u = rand() * 4;
    for (const t of ball(2, rand() * 6)) {
      if (t[0][1] + t[1][1] + t[2][1] < low * 3) continue;
      // Rounded to a few centimeters, which makes the file much smaller.
      const three = t.map((p) => plus([x, y, z], p, r * bump(p)).map((v) => Math.round(v / 0.064) * 0.064));
      m.position.push(...three.flat()); m.normal.push(...t.flat());
      m.uv.push(...three.flatMap((p) => [u + 2 + (p[0] - x + (p[1] - y) * 0.4) / 1.9, u + 2 + (p[2] - z + (p[1] - y) * 0.8) / 1.9].map((v) => Math.round(v * 16) / 16)));
    }
  };
  SPHERES.forEach((o, i) => {
    // Each floor is round and is planted along its edge. The top one of a smaller sphere is planted all over.
    FLOORS[i].forEach(([h, wide = 99], k) => {
      const top = i && k === FLOORS[i].length - 1, r = min(wide, sqrt((o.r - 1.4) ** 2 - (h - MIDDLE) ** 2) - (k ? 0.8 : 0)), low = h - 0.4;
      let ring = Array.from({ length: 36 }, (_, j) => [o.e + r * cos((j / 36) * 2 * PI), h, -o.n - r * sin((j / 36) * 2 * PI)]);
      for (const c of inside(i, -99)) ring = clip(ring, c);
      const under = ring.map((p) => [p[0], low, p[2]]);
      s.skin(SLAB, [ring]);
      s.skin(CEILING, [under, ring], { cap: false, base: true });
      const spots = [];
      for (let tries = 0; tries < 400 && spots.length < (top ? r * r * 0.09 : r * 0.4); tries++) {
        const size = (top ? 1.5 : 1.2) + rand() * (top ? 1.6 : 1.2), a = rand() * 2 * PI, room = sqrt(max(0, (o.r - 0.7) ** 2 - (h + size * 1.2 - MIDDLE) ** 2)) - size * 1.15, far = top ? sqrt(rand()) * min(r, room) : min(r - size * 0.3, room) - rand() * 1.5, [x, z] = [far * cos(a), -far * sin(a)];
        if (cuts[i].some((c) => dot(c.side, [x, 0, z]) > c.far - size * 0.2) || spots.some(([u, v, q]) => hypot(u - x, v - z) < (q + size) * 0.75)) continue;
        spots.push([x, z, size]); bush(o.e + x, h + size * 0.65, -o.n + z, size);
      }
    });
  });
  for (const [e, n, h] of SHRUBS) { const r = min(1.3, max(0.85, h * 0.55)); bush(e, ground(e, n) + h - r, -n, r, leaves[2], -0.35); }
}

/** How many times the picture of the glass repeats on one pane. Fewer, and it would turn into a cutout up close. */
const TILES = 30;
const pictured = () => ({ position: [], normal: [], uv: [], color: [] });
const rgb = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
/** Smooth noise from 0 to 1. `spot` gives each whole point its value. */
const smooth = (spot, p) => { const low = p.map(Math.floor), f = p.map((v, j) => { const t = v - low[j]; return t * t * (3 - 2 * t); }); let sum = 0; for (let c = 0; c < 2 ** p.length; c++) sum += spot(low.map((v, j) => v + ((c >> j) & 1))) * f.reduce((w, t, j) => w * ((c >> j) & 1 ? t : 1 - t), 1); return sum; };
const dice = (p) => { const v = sin(p.reduce((h, q, j) => h + q * [127.1, 311.7, 74.7][j], 0)) * 43758.5453; return v - Math.floor(v); };
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), LINE = rgb(FRAME.split(" ")[1]).map((v) => linear(v / 255));
/** What a pane looks like from the way it faces: dark low down, where the room shows, and more often a mirror of the sky toward the top. Neighbors look alike, as reflections do. */
function pane(way, p) {
  const patch = smooth(dice, p.map((v) => v / 4.2)) * 0.75 + dice(p.map((v) => Math.round(v * 9))) * 0.25, kind = patch < way[1] * 0.9 - 0.13 ? "sky" : "clear", { low, high } = GLASS[kind], much = Math.round(8 * min(1, max(0, way[1] * 1.15 + (patch - 0.5) * 0.7))) / 8;
  return [kind, rgb(low).map((v, j) => linear(mix(v, rgb(high)[j], much) / 255))];
}
/** Adds one triangle to a set that wears a picture. */
function for3(set, three, normal, uv, color) { for (const p of three) { set.position.push(...p.slice(0, 3)); set.normal.push(...normal(p.slice(0, 3))); set.uv.push(...uv(p)); set.color.push(...color); } }
/** Thin bars from the middle of a cell to its corners, on nothing. */
async function spokes(many) {
  const n = 256, half = (THIN / 2 / 2.4) * 0.48 * n, data = Buffer.alloc(n * n * 4, 255);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const [u, v] = [x + 0.5 - n / 2, y + 0.5 - n / 2], away = min(...Array.from({ length: many }, (_, k) => { const a = (k / many) * 2 * PI; return u * cos(a) + v * sin(a) < 0 ? 99 : abs(v * cos(a) - u * sin(a)); }));
    data[(y * n + x) * 4 + 3] = Math.round(255 * min(1, max(0, half - away + 0.5)));
  }
  return sharp(data, { raw: { width: n, height: n, channels: 4 } }).png().toBuffer();
}
/** A picture of leaves that repeats without a seam. */
async function foliage([light, dark]) {
  const n = 128, data = Buffer.alloc(n * n * 3), [a, b] = [rgb(light), rgb(dark)], around = (m) => (p) => dice([((p[0] % m) + m) % m + m, ((p[1] % m) + m) % m]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = [8, 16, 32].reduce((s, m, k) => s + smooth(around(m), [(x / n) * m, (y / n) * m]) * [0.35, 0.4, 0.25][k], 0), t = min(1, max(0, (v - 0.3) * 2.4)); for (let j = 0; j < 3; j++) data[(y * n + x) * 3 + j] = mix(b[j], a[j], t); }
  return sharp(data, { raw: { width: n, height: n, channels: 3 } }).png().toBuffer();
}
/** Adds the glass and the leaves to a .glb file. The map has no see-through surface, but a picture that is partly see-through lets part of what is behind it show. */
async function withPictures(file, sets) {
  const long = file.readUInt32LE(12), g = JSON.parse(file.subarray(20, 20 + long).toString()), chunks = [file.subarray(28 + long)];
  let at = chunks[0].length;
  const add = (b) => { const pad = Buffer.alloc((4 - (b.length % 4)) % 4), view = g.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: b.length }) - 1; chunks.push(b, pad); at += b.length + pad.length; return view; };
  const list = (v, type, n) => g.accessors.push({ bufferView: add(Buffer.from(new Float32Array(v).buffer)), componentType: 5126, count: v.length / n, type }) - 1;
  Object.assign(g, { images: [], textures: [] });
  for (const { png, name, lit, position, normal, uv, color } of sets) {
    const index = g.textures.push({ source: g.images.push({ mimeType: "image/png", bufferView: add(png) }) - 1 }) - 1;
    // On a phone, a picture on many triangles becomes a plain color, and the name says what it is made of then.
    const material = g.materials.push({ name, ...(lit && { emissiveFactor: [1, 1, 1] }), pbrMetallicRoughness: { baseColorTexture: { index }, metallicFactor: 0 } }) - 1;
    g.meshes[0].primitives.push({ attributes: { POSITION: list(position, "VEC3", 3), NORMAL: list(normal, "VEC3", 3), TEXCOORD_0: list(uv, "VEC2", 2), ...(color.length && { COLOR_0: list(color, "VEC3", 3) }) }, material });
  }
  g.buffers[0].byteLength = at;
  let head = JSON.stringify(g); head += " ".repeat((4 - (head.length % 4)) % 4);
  const u = (...v) => Buffer.from(new Uint32Array(v).buffer);
  return Buffer.concat([u(0x46546c67, 2, 28 + head.length + at, head.length, 0x4e4f534a), Buffer.from(head), u(at, 0x004e4942), ...chunks]);
}

/** Everything, as one .glb file. */
async function detailed() {
  const { s, glass, bars, leaves } = spheres(), see = (stops) => sharp({ create: { width: 16, height: 16, channels: 4, background: { r: 255, g: 255, b: 255, alpha: stops } } }).png().toBuffer();
  return withPictures(glb(s), [
    ...await Promise.all(Object.entries(glass).map(async ([k, g]) => ({ ...g, name: "glass", png: await see(GLASS[k].stops) }))),
    ...await Promise.all(bars.map(async (b, i) => ({ ...b, name: "paint", png: await spokes(i === 2 ? 5 : 6) }))),
    // Plants inside are lit after dark. The beds outside are not.
    ...await Promise.all(leaves.map(async (l, i) => ({ ...l, name: i < 2 ? "lamp" : "paint", png: await foliage(LEAVES[i]), lit: i < 2 }))),
  ]);
}
async function put() {
  const folder = fileURLToPath(new URL("../../../places/us/seattle/", import.meta.url)), place = json("place.json"), scene = json("scene.json"), outlines = outlinesOf(scene), id = "amazon-spheres", building = "w868099742";
  if (!outlines.has(building)) outlines.set(building, []);
  const { soup: s, ...pictures } = await readGlb(await detailed()), { corners, faces } = await lightShape((await readGlb(glb(fromAfar()))).soup);
  const model = { id, name: "Amazon Spheres", building, by: "SadeekFarhan21", at: SPOT, source: "https://github.com/william-wei-zhu/opencities/blob/main/site/scripts/art/seattle-spheres.mjs", license: "MIT", near: true, replaces: [], notes: NOTES, corners, faces };
  const bad = checkModel(model, `${id}.json`, { center: place.center, reach: scene.reach, outlines, low: lowestOf(scene.hills) });
  if (bad.length) throw new Error(bad.join("\n"));
  const { full, small, faces: count, smallFaces } = await packNear(s, pictures);
  for (const f of ["models", "near"]) mkdirSync(join(folder, f), { recursive: true });
  writeFileSync(join(folder, "near", `${id}.bin`), full);
  writeFileSync(join(folder, "near", `${id}-small.bin`), small);
  saveModel(folder, model);
  writeFileSync(join(folder, "scene.json"), JSON.stringify(addToScene(json("scene.json"), model, place.center)));
  console.log(`${count} triangles in ${Math.round(full.length / 1024)} KB up close, ${smallFaces} in ${Math.round(small.length / 1024)} KB on a phone, ${faces.reduce((n, f) => n + (f.length - 2) / 3, 0)} from far away`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const out = process.argv[2];
  if (out) { mkdirSync(out, { recursive: true }); writeFileSync(join(out, "amazon-spheres.glb"), await detailed()); } else await put();
}
