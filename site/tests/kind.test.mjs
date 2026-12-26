import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { kindOf } from "../src/lib/kind.ts";
import { english, LANGUAGES, textIn } from "../src/lib/language.ts";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const inLanguage = (l) => textIn(read(`../src/i18n/${l}.json`), l);

test("the most common kinds have a word in every language", () => {
  const common = ["public", "service", "college", "social_facility", "warehouse", "clinic", "kindergarten", "detached", "terrace", "police", "chapel", "transportation", "doctors", "arts_centre", "garage", "fuel", "post_office", "toilets", "childcare", "hostel", "temple", "mosque", "courthouse", "cinema", "marketplace", "synagogue", "townhall", "cathedral"];
  for (const l of Object.keys(LANGUAGES)) {
    // A kind without a word never asks for one, and comes back as OpenStreetMap writes it.
    const words = read(`../src/i18n/${l}.json`);
    assert.deepEqual(common.filter((use) => kindOf(use, { t: (key) => (words[key] ? "found" : "missing") }) !== "found"), [], l);
  }
});
test("a building's kind is in the visitor's language", () => {
  const says = (l, ...uses) => uses.map((use) => kindOf(use, inLanguage(l)));
  assert.deepEqual(says("ja", "clinic", "police", "restaurant"), ["クリニック", "警察", "レストラン"]);
  assert.deepEqual(says("de", "detached", "terrace", "company", "garages"), ["Wohnhaus", "Wohnhaus", "Büros", "Garage"]);
});
test("a rare kind stays in English, and one that says nothing is left out", () => {
  assert.equal(kindOf("water_tower", inLanguage("fr")), "water tower");
  for (const use of [undefined, "", "yes", "civic"]) assert.equal(kindOf(use, english), undefined);
});
