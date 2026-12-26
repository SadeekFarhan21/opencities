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
const NOTES = "Drawn for OpenCities. The three spheres are fitted to about 4,200 points of the public laser scan (USGS 3DEP, King County 2021), half of them within 4 cm. The frame is on purpose a plain lattice of six-sided cells, not the architects' own pattern, which is their recent design. Floors and plants are made up to show a planted glasshouse: no plan of the inside was used. Colors, bar width and lighting are estimated, without a photo. Doors and the edge at the ground are left out.";
/** The glass goes this far below the ground at SPOT, because the ground around falls by about 4 m. */
const FOOT = -4;

/** How wide the bars are, in meters. */
const BAR = 0.32;
const FRAME = "paint #ffffff", RIB = "paint #fefefe", SLAB = "paint #efeee8", CEILING = "lamp #f1ead9";
/** How much of the light the glass stops, its color under the sky, and the color it takes from the plants behind it. */
const GLASS = { stops: 0.45, sky: "#dcebf7", green: "#a8d880" };
/** Two greens, each a small picture of leaves. */
const LEAVES = [["#a6dd70", "#5f9f42"], ["#cbea8c", "#80b855"]];
/** Heights of the floors in each sphere, above SPOT. Five storeys are on the map, and their heights are estimated. */
const FLOORS = [[0.3, 5, 9.3, 13.6], [-1.6, 5, 9.3], [1.5, 6]];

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
const inside = (i, foot = FOOT) => [(p) => p[1] - foot, ...cuts[i].map((c) => (p) => c.at - dot(c.side, p))];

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
  s.quad(m, at(a, -1, 0), at(b, -1, 0), at(b, 1, 0), at(a, 1, 0));
  s.quad(m, at(a, -1, 1), at(b, -1, 1), at(b, -1, 0), at(a, -1, 0));
  s.quad(m, at(a, 1, 0), at(b, 1, 0), at(b, 1, 1), at(a, 1, 1));
}

export function spheres() {
  const s = shape(), normals = [], glass = pictured(), leaves = LEAVES.map(pictured);
  SPHERES.forEach((o, i) => {
    const mid = middle(o), keep = inside(i);
    const face = (points, normal) => { for (const k of keep) points = clip(points, k); for (let k = 1; k + 1 < points.length; k++) { const three = [points[0], points[k], points[k + 1]]; if (hypot(...cross(sub(three[1], three[0]), sub(three[2], three[0]))) > 1e-3) { s.tri(FRAME, ...three); normals.push(...three.flatMap(normal)); } } }, out = (p) => unit(sub(p, mid));
    // Each cell has its own half of the bars around it, so they meet in clean corners.
    for (const { mid: c, ring } of lattice(o)) {
      const hub = plus(mid, c, o.r), outer = ring.map((p) => plus(mid, p, o.r)), hole = outer.map((p) => plus(p, sub(hub, p), BAR / 2 / 0.87 / hypot(...sub(hub, p)))), deep = hole.map((p) => plus(p, out(p), -0.35));
      ring.forEach((_, k) => { const n = (k + 1) % ring.length, side = unit(cross(sub(hole[n], hole[k]), out(hole[k]))); face([outer[k], outer[n], hole[n], hole[k]], out); face([hole[k], hole[n], deep[n], deep[k]], () => side.map((v) => -v)); });
    }
    // Panes sit just behind the frame. They are finer than its cells where that makes the edge rounder.
    for (const t of ball(o.cells + 1, o.turn)) {
      let pane = t.map((v) => plus(mid, v, o.r - 0.12));
      for (const k of keep) pane = clip(pane, k);
      for (let k = 1; k + 1 < pane.length; k++) {
        const three = [pane[0], pane[k], pane[k + 1]], x = unit(sub(three[1], three[0])), up = unit(sub(three[0], mid)), y = cross(up, x);
        if (hypot(...cross(sub(three[1], three[0]), sub(three[2], three[0]))) < 0.01) continue;
        const flat = three.map((p) => { const d = sub(p, three[0]); return [dot(d, x), dot(d, y)]; }), low = [0, 1].map((j) => min(...flat.map((f) => f[j])));
        glass.position.push(...three.flat()); glass.normal.push(...three.flatMap((p) => unit(sub(p, mid)))); glass.uv.push(...flat.flatMap((f) => f.map((v, j) => (v - low[j]) * TILES)));
        glass.color.push(...three.flatMap((p) => tint(p)));
      }
    }
  });
  // A white rib where two spheres meet.
  SPHERES.forEach((o, i) => cuts[i].forEach((c) => {
    if (SPHERES.findIndex((q) => abs(dot(c.side, middle(q)) - dot(c.side, middle(o))) > 0.1 && q !== o) < i) return;
    const mid = plus(middle(o), c.side, c.far), flat = cross([0, 1, 0], c.side), n = 40, at = (k) => plus(plus(mid, flat, c.r * sin((k / n) * 2 * PI)), [0, 1, 0], c.r * cos((k / n) * 2 * PI));
    for (let k = 0; k < n; k++) { const [a, b] = [at(k), at(k + 1)]; if (min(a[1], b[1]) > FOOT) strut(s, RIB, a, b, mid, 0.55, 0.4); }
  }));
  inner(s, leaves);
  return { s: { sets: s.sets, normals: new Map([[FRAME, normals]]) }, glass, leaves };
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
      const middleOf = unit(plus(plus(t[0], t[1]), t[2])), m = middleOf[1] < 0.75 && dice(middleOf.map((v) => Math.round(v * 50))) < 0.2 ? "lamp #6c8c60" : middleOf[1] < 0.55 ? "paint #7f9a76" : "paint #8fa69a";
      for (let j = 1; j + 1 < core.length; j++) s.tri(m, core[0], core[j], core[j + 1]);
    }
  });
  return s;
}

/** Floors and greenery behind the glass. No open plan of the inside was found, so their places are made up, to show what kind of room it is. */
function inner(s, leaves) {
  const rand = ((a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(7);
  /** An uneven ball of leaves. */
  const bush = (x, y, z, r) => {
    const m = leaves[Math.floor(rand() * leaves.length)], bumps = new Map(), bump = (p) => { const k = key(p); if (!bumps.has(k)) bumps.set(k, 0.8 + rand() * 0.4); return bumps.get(k); }, u = rand() * 4;
    for (const t of ball(2, rand() * 6)) {
      const three = t.map((p) => plus([x, y, z], p, r * bump(p)));
      m.position.push(...three.flat()); m.normal.push(...t.flat());
      m.uv.push(...three.flatMap((p) => [u + 2 + (p[0] - x + (p[1] - y) * 0.4) / 2.6, u + 2 + (p[2] - z + (p[1] - y) * 0.8) / 2.6]));
    }
  };
  SPHERES.forEach((o, i) => {
    // Each floor is round, stops short of the glass, and is planted along its edge. The top one is planted all over.
    FLOORS[i].forEach((h, k) => {
      const top = k === FLOORS[i].length - 1, r = sqrt((o.r - 1.4) ** 2 - (h - MIDDLE) ** 2) - (k ? 0.8 : 0), low = h - 0.4;
      let ring = Array.from({ length: 36 }, (_, j) => [o.e + r * cos((j / 36) * 2 * PI), h, -o.n - r * sin((j / 36) * 2 * PI)]);
      for (const c of inside(i, -99)) ring = clip(ring, c);
      const under = ring.map((p) => [p[0], low, p[2]]);
      s.skin(SLAB, [ring]);
      s.skin(CEILING, [under, ring], { cap: false, base: true });
      const spots = [];
      for (let tries = 0; tries < 400 && spots.length < (top ? r * r * 0.17 : r * 0.7); tries++) {
        const size = (top ? 1.5 : 1.2) + rand() * (top ? 1.6 : 1.2), a = rand() * 2 * PI, room = sqrt(max(0, (o.r - 0.7) ** 2 - (h + size * 1.2 - MIDDLE) ** 2)) - size * 1.15, far = top ? sqrt(rand()) * min(r, room) : min(r - size * 0.3, room) - rand() * 1.5, [x, z] = [far * cos(a), -far * sin(a)];
        if (cuts[i].some((c) => dot(c.side, [x, 0, z]) > c.far - size * 0.2) || spots.some(([u, v, q]) => hypot(u - x, v - z) < (q + size) * 0.75)) continue;
        spots.push([x, z, size]); bush(o.e + x, h + size * 0.65, -o.n + z, size);
      }
    });
  });
}

/** How many times a meter the picture of the glass repeats. Up to 32 copies fit on one pane. */
const TILES = 6;
const pictured = () => ({ position: [], normal: [], uv: [], color: [] });
const rgb = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
/** Smooth noise from 0 to 1. `spot` gives each whole point its value. */
const smooth = (spot, p) => { const low = p.map(Math.floor), f = p.map((v, j) => { const t = v - low[j]; return t * t * (3 - 2 * t); }); let sum = 0; for (let c = 0; c < 2 ** p.length; c++) sum += spot(low.map((v, j) => v + ((c >> j) & 1))) * f.reduce((w, t, j) => w * ((c >> j) & 1 ? t : 1 - t), 1); return sum; };
const dice = (p) => { const v = sin(p.reduce((h, q, j) => h + q * [127.1, 311.7, 74.7][j], 0)) * 43758.5453; return v - Math.floor(v); };
/** The glass takes a little of the green behind it, most of it low down. */
function tint(p) {
  const patch = smooth(dice, p.map((v) => v / 3.4)), much = Math.round(12 * min(1, max(0, (patch - 0.32) * 2.4 + 0.36 - max(0, p[1] - MIDDLE) / 26))) / 12, [a, b] = [rgb(GLASS.sky), rgb(GLASS.green)];
  return a.map((v, j) => { const c = mix(v, b[j], much) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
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
  const { s, glass, leaves } = spheres(), pane = await sharp({ create: { width: 16, height: 16, channels: 4, background: { r: 255, g: 255, b: 255, alpha: GLASS.stops } } }).png().toBuffer();
  return withPictures(glb(s), [{ ...glass, name: "glass", png: pane }, ...await Promise.all(leaves.map(async (l, i) => ({ ...l, name: "lamp", png: await foliage(LEAVES[i]), lit: true })))]);
}
async function put() {
  const folder = fileURLToPath(new URL("../../../places/us/seattle/", import.meta.url)), json = (f) => JSON.parse(readFileSync(join(folder, f), "utf8")), place = json("place.json"), scene = json("scene.json"), outlines = outlinesOf(scene), id = "amazon-spheres", building = "w868099742";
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
