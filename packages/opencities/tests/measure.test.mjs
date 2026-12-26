import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { area } from "../src/builder/geo.mjs";
import { shapeBridge } from "../src/builder/bridges.mjs";
import { cells, factsAfter, fromScan, liftDecks, lookAgain, towersOf } from "../src/builder/measure.mjs";
import { EMPTY, withHigh } from "../src/builder/scan.mjs";
import { color, rowOf } from "../src/builder/sections.mjs";

// A 40 by 40 meter block, in half meters, with a 20 by 20 meter tower in one corner.
const ring = [[0, 0], [80, 0], [80, 80], [0, 80]], points = [];
for (let x = 1; x < 80; x += 2) for (let y = 1; y < 80; y += 2) points.push([x, y, x < 40 && y < 40 ? 90 : 12]);

test("an outline covers its own square meters", () => {
  let count = 0;
  cells(ring, 100, 200, () => count++);
  assert.equal(count, 1600);
});

test("a tower on a wide base is found in the scan", () => {
  const read = fromScan(ring, points, 1600);
  assert.equal(read.low, 12);
  assert.equal(read.high, 90);
  const towers = towersOf(ring, points.filter((p) => p[2] >= read.line));
  assert.equal(towers.length, 1);
  assert.ok(Math.abs(Math.abs(area(towers[0])) - 400) < 60);
});

test("a building the scan barely saw keeps its old height", () => {
  assert.equal(fromScan(ring, points.slice(0, 100), 1600), null);
});

test("pure colors become daylight colors, and calm ones stay", () => {
  assert.equal(color("#97604e"), "#97604e");
  assert.notEqual(color("#ff0000"), "#ff0000");
  assert.equal(color("nonsense"), "");
});

test("a raised road takes the scan's height, and passes straight under what hides it", () => {
  const half = 100, n = 200, bridge = new Int16Array(n * n).fill(EMPTY);
  // The road climbs from 10 m to 20 m going east. The scan can't see its middle.
  for (let r = 90; r < 110; r++) for (let c = 0; c < n; c++) if (c < 85 || c > 115) bridge[r * n + c] = 100 + c / 2;
  const deck = [10];
  for (let x = -160; x <= 160; x += 40) deck.push(x, 0, 60);
  assert.equal(liftDecks({ n, half, bridge }, [deck], () => 0), 1);
  const ups = deck.slice(1).filter((_, i) => i % 3 === 2).map((v) => v / 2);
  ups.forEach((v, i) => assert.ok(Math.abs(v - (11 + i)) <= 1, `${v} at ${i}`));
});

test("cable-stayed bridges hang from their towers", () => {
  const b = { type: "stayed", deck: 15, width: 38, color: "#ffffff", stays: 10, backStays: "middle", towers: [{ at: [42.36949, -71.06409], top: 100, deck: 20 }, { at: [42.36795, -71.06234], top: 91, deck: 10 }], ends: [[42.3702, -71.0649], [42.3673, -71.0617]] };
  const { beams } = shapeBridge(b, [42.358, -71.078], () => 0);
  assert.ok(beams.every((m) => m.slice(1).every(Number.isFinite)));
  assert.equal(Math.max(...beams.flatMap((m) => [m[4], m[7]])), 200);
  // Each tower has 10 cables on one side in the middle, and 20 on the other.
  assert.equal(beams.filter((m) => m[1] === 0.16).length, 60);
});

test("a scan that marks no roofs is told apart from one that does", async () => {
  const { sortedOut } = await import("../src/builder/measure.mjs");
  const EMPTY = -32768, ground = new Int16Array(7000).fill(100), none = new Int16Array(7000).fill(EMPTY), some = Int16Array.from(none, (v, k) => (k % 5 ? v : 300));
  assert.equal(sortedOut({ roof: none, ground }), false);
  // A few points marked by mistake don't make a scan a sorted one.
  none[0] = 300;
  assert.equal(sortedOut({ roof: none, ground }), false);
  assert.equal(sortedOut({ roof: some, ground }), true);
});

test("an indoor arena isn't an open stadium", async () => {
  const { hasRoof } = await import("../src/builder/scene.mjs");
  for (const sport of ["basketball;hockey", "ice_hockey"]) assert.equal(hasRoof({ sport }), true);
  for (const sport of [undefined, "baseball", "american_football;soccer", "field_hockey", "athletics;basketball"]) assert.equal(hasRoof({ sport }), false);
});

// A hilly map as `npm run new` leaves it, with its zero `low` meters above the sea: a river at 0, a bridge road at 20 m and a tower to 40 m. All in half meters.
const inland = (low) => ({
  hills: { half: 100, across: 3, low, steps: [0, 300, -300, 0, 300, -300, 0, 300, -300] },
  decks: [[10, ...[-160, -120, -80, -40, 0, 40, 80, 120, 160].flatMap((x) => [x, 0, 40])], [1, -160, 0, 80, 160, 0, 80]], posts: [[0, 0, 36.4, 1.57, 10]],
  beams: [["#ffffff", 1, 0, 0, -4, 0, 0, 80]], beyond: { half: 200, across: 2, ring: 1, steps: [10, 5, -5, 5] },
  buildings: [["w1", 60, 0, 0, 20, 0, 20, 20]], parts: [], stadiums: [[30, 0, 0, 9, 0, 9, 9]], falls: [["Example Falls", 50, 1, 0, 0, 5, 5]], peaks: [["Example Peak", 0, 0, 350, 1]],
});

test("everything a new map holds at its own height is counted from the sea before measuring", async () => {
  const { countFromSea } = await import("../src/builder/measure.mjs"), { groundFrom } = await import("../src/builder/bridges.mjs");
  const before = inland(214.8), scene = inland(214.8);
  assert.equal(countFromSea(scene), 214.8);
  for (const [i, d] of scene.decks.entries()) d.slice(1).forEach((v, k) => assert.equal(v, k % 3 === 2 ? before.decks[i][k + 1] + 429.6 : before.decks[i][k + 1]));
  assert.deepEqual(scene.posts, [[0, 0, 466, 1.57, 10]]);
  assert.deepEqual(scene.beams, [["#ffffff", 1, 0, 0, 425.6, 0, 0, 509.6]]);
  // The country past the edge rises as a whole and keeps its shape.
  const [old, now] = [before, scene].map((s) => groundFrom(s.beyond));
  for (const q of [[-400, 400], [0, 0], [300, -200]]) assert.ok(Math.abs(now(q) - old(q) - 214.8) < 0.01);
  for (const k of ["buildings", "parts", "stadiums", "falls", "peaks"]) assert.deepEqual(scene[k], before[k]);
});

test("a map whose zero is the sea already stays exactly as it was", async () => {
  const { countFromSea } = await import("../src/builder/measure.mjs");
  for (const low of [0, undefined]) { const scene = inland(low); assert.equal(countFromSea(scene), 0); assert.deepEqual(scene, inland(low)); }
});

test("an inland bridge keeps the height the scan saw, and doesn't fall to the river", async () => {
  const { countFromSea } = await import("../src/builder/measure.mjs");
  const half = 100, n = 200, bridge = new Int16Array(n * n).fill(EMPTY), scene = inland(214.8), river = () => 216;
  for (let r = 90; r < 110; r++) for (let c = 0; c < n; c++) bridge[r * n + c] = 2431;
  const heights = (d) => d.slice(1).filter((_, i) => i % 3 === 2).map((v) => v / 2);
  // Counted from the wrong zero, the road is under the ground, and is laid on the river.
  const wrong = structuredClone(scene.decks); liftDecks({ n, half, bridge }, wrong, river);
  assert.ok(heights(wrong[0]).every((v) => v < 217));
  countFromSea(scene); liftDecks({ n, half, bridge }, scene.decks, river);
  assert.ok(heights(scene.decks[0]).every((v) => Math.abs(v - 243.1) < 0.1));
});

test("a scan that calls towers noise gives their roofs back, without its birds", () => {
  const n = 20, other = new Int16Array(n * n).fill(EMPTY), high = new Int16Array(n * n).fill(EMPTY);
  other.fill(1300, 0, n);
  for (let r = 5; r < 10; r++) for (let c = 5; c < 10; c++) high[r * n + c] = 4100 + c;
  high[15 * n + 15] = 6000;
  withHigh(other, high, n);
  assert.equal(other[7 * n + 7], 4107);
  assert.equal(other[15 * n + 15], EMPTY);
  assert.equal(other[3], 1300);
});

test("stored heights follow the scan, and a recorded highest point isn't lost", () => {
  const block = (id, top) => [id, top * 2, 0, 0, 20, 0, 20, 20], part = (id, top) => [top * 2, 0, 0, 0, 0, 0, "", "", 1, id, 0, 0, 20, 0, 20, 20];
  const buildings = [["floors", 16], ["none", 9], ["near", 97], ["spire", 45], ["unseen", 60], ["nameless", 12], ["lobby", 20]].map(([id, top]) => block(id, top)), parts = [part("lobby", 134.5), part("newer", 12), part("newer", 90)];
  // 10.8 m is three floors. Nobody recorded it.
  const facts = { floors: { name: "Hall", height: 10.8 }, none: { name: "House" }, near: { height: 100 }, spire: { height: 58 }, unseen: { height: 10.8 }, lobby: { height: 19.3 }, newer: { height: 10.8 } };
  const read = new Set([...buildings.filter((b) => b[0] !== "unseen"), ...parts.slice(0, 2)]), late = { floors: { year: "2021-05", height: 10.8 }, none: { year: "2020" }, near: { height: 173.4 } };
  assert.equal(factsAfter(facts, { buildings, parts }, read), 3);
  assert.deepEqual(facts, { floors: { name: "Hall", height: 16 }, none: { name: "House", height: 9 }, near: { height: 100 }, spire: { height: 58 }, unseen: { height: 10.8 }, lobby: { height: 134.5 }, newer: { height: 10.8 } });
  // From the scan's year, or far below its floors: it may have been a building site.
  assert.equal(factsAfter(late, { buildings, parts }, read, 2021), 1);
  assert.deepEqual(late, { floors: { year: "2021-05", height: 10.8 }, none: { year: "2020", height: 9 }, near: { height: 173.4 } });
});

test("a low section that turns out to be a wall gets windows, and what is bare for a reason stays bare", () => {
  const at = (t, top, base) => { const r = rowOf(t, ring, top, base); return [...r, 1, "w1", ...ring.flat()]; }, glass = { "building:material": "glass" };
  const after = (p, top, others = []) => { const was = (p[0] - p[1]) / 2; p[0] = top * 2; lookAgain(p, was, [p, ...others]); return p[5]; };
  const wide = at(glass, 122, 16);
  // The floor between REN's shops and its tower in Seattle, which the scan step made 80 m tall.
  assert.equal(after(at(glass, 9.83, 8.18), 92.5, [wide]), 1);
  assert.equal(after(at({}, 2.5), 14.5), 0);
  assert.equal(after(at(glass, 9.83, 8.18), 10, [wide]), 3, "still too low");
  assert.equal(after(at({ "building:material": "metal" }, 2.5), 14.5), 3, "metal");
  assert.equal(after(at({ historic: "monument" }, 2.5), 14.5), 3, "a monument");
  assert.equal(after(at({ "roof:shape": "pyramidal" }, 2.5), 14.5), 3, "a spire");
  assert.equal(after(at({}, 2.5), 14.5, [at({ building: "church" }, 20)]), 3, "a church's low section");
});

test("measuring a place writes its facts and gives a stretched section its windows", () => {
  const folder = mkdtempSync(join(tmpdir(), "measure-")), hash = (v, n) => createHash("sha256").update(v).digest("hex").slice(0, n), save = (f, v) => writeFileSync(join(folder, f), v), json = (f) => JSON.parse(readFileSync(join(folder, f), "utf8"));
  try {
    const center = [47.6, -122.3], half = 105, n = half * 2, box = (x, y, w) => [x, y, x + w * 2, y, x + w * 2, y + w * 2, x, y + w * 2], grids = Object.fromEntries(["ground", "roof", "plant", "bridge", "other"].map((k) => [k, new Int16Array(n * n).fill(k === "ground" ? 0 : EMPTY)]));
    const stand = (x, y, w, up) => cells(tower(box(x, y, w)), half, n, (k) => { grids.other[k] = up * 10; }), tower = (f) => f.flatMap((v, i) => (i % 2 ? [] : [[v, f[i + 1]]]));
    // A hall of three floors that is 20 m tall, and a tower with a thin floor between its shops and its glass, where the scan sees a wall of 60 m.
    stand(-160, -160, 40, 20); stand(0, 0, 40, 13); stand(0, 0, 34, 60); stand(16, 16, 24, 90);
    const scan = hash(JSON.stringify(["T_2021", center, half, 10, 1]), 20);
    for (const [k, g] of Object.entries(grids)) save(`scan-${scan}-${k}.bin`, Buffer.from(g.buffer));
    save(hash("https://raw.githubusercontent.com/hobuinc/usgs-lidar/master/boundaries/resources.geojson", 32), JSON.stringify({ features: [{ properties: { name: "T_2021" }, geometry: { type: "Polygon", coordinates: [[[-123, 47], [-122, 47], [-122, 48], [-123, 48]]] } }] }));
    const part = (top, base, look, ring) => [top * 2, base * 2, 0, 0, 0, look, "", "", 1, "w2", ...ring];
    save("place.json", JSON.stringify({ id: "us/test", name: "Test", center, reach: 100, built: "2026-12-26", counts: {}, sources: [] }));
    save("scene.json", JSON.stringify({ hills: { half, across: 3, low: 0, steps: Array(9).fill(0) }, buildings: [["w1", 22, ...box(-160, -160, 40)]], parts: [part(8, 0, 1, box(0, 0, 40)), part(10, 8, 3, box(0, 0, 34)), part(88, 10, 1, box(16, 16, 24))], roads: [], land: [], water: [], islands: [] }));
    save("facts.json", JSON.stringify({ w1: { name: "Hall", height: 10.8 }, w2: { name: "Tower", height: 19.3 } }));
    save("trees.bin", "");
    execFileSync(process.execPath, ["--input-type=module", "-e", `const { measure } = await import(${JSON.stringify(new URL("../src/builder/measure.mjs", import.meta.url).href)}); (await measure(${JSON.stringify(folder)}, () => {})).save();`], { env: { ...process.env, OPENCITIES_CACHE: folder } });
    const { parts } = json("scene.json");
    assert.deepEqual(json("facts.json"), { w1: { name: "Hall", height: 20 }, w2: { name: "Tower", height: 90 } });
    assert.deepEqual(parts[1].slice(0, 2), [120, 26]);
    assert.deepEqual(parts.map((p) => p[5]), [1, 1, 1]);
  } finally { rmSync(folder, { recursive: true }); }
});
