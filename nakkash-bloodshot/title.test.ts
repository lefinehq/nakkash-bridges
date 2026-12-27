// node --test title.test.ts   (needs neither program)
import assert from "node:assert/strict";
import { test } from "node:test";
import { clearScene, overShot, perSecond, seconds } from "./title.ts";

const scene = () => ({
  nakkash: 1,
  size: "1920x1080",
  fps: 30,
  dur: "$length",
  bg: "$paper",
  slots: { title: { text: "NEW" }, paper: { color: [0, 0, 0, 1] }, length: { number: 4 } },
  layers: [{ id: "plate", rect: "1920x1080" }, { id: "big", text: "$title" }, { id: "small", text: "hello", matte: "plate alpha" }],
});
const shot = { path: "/films/shot.mp4", seconds: 2, rate: 60 };
type Any = any;

test("rates and lengths are read in every form", () => {
  assert.equal(perSecond("30"), 30);
  assert.equal(perSecond("30000/1001").toFixed(3), "29.970");
  assert.equal(seconds(scene()), 4);
  assert.equal(seconds({ ...scene(), dur: "90f" }), 3);
});

test("the background goes, and a dropped layer still cuts the others", () => {
  const clear = clearScene(scene(), { drop: ["plate"], set: { title: "one\\ntwo" } }) as Any;
  assert.equal(clear.bg, "#00000000");
  assert.equal(clear.layers[0].hidden, true);
  assert.equal(clear.slots.title.text, "one\ntwo");
});

test("names that are not there are refused with those that are", () => {
  assert.throws(() => clearScene(scene(), { set: { headline: "x" } }), /no slot "headline"; it has title, paper, length/);
  assert.throws(() => clearScene(scene(), { drop: ["sky"] }), /no layer "sky"; it has plate, big, small/);
  assert.throws(() => clearScene(scene(), { set: { length: "9" } }), /takes no word or colour/);
  assert.throws(() => overShot(scene(), "/films", shot, { behind: ["big"] }), /needs --mask/);
});

test("the shot holds its last picture under a longer title", () => {
  const film = overShot(scene(), "/films", shot, { at: 15 }) as Any;
  assert.equal(film.dur, "135f");
  assert.deepEqual(film.layers[0].anim.remap, [["0s", 0], [`${2 - 1 / 60}s`, 2 - 1 / 60]]);
  assert.equal(film.layers[1].offset, "15f");
});

test("a composition inside the title finds its words", () => {
  const film = overShot(scene(), "/films", shot, { set: { title: "RAW" } }) as Any;
  assert.equal(film.slots.title.text, "RAW");
});

test("a word behind the subject is drawn below it, the rest above", () => {
  const film = overShot(scene(), "/films", shot, { behind: ["big"], mask: "/films/mask.mp4" }) as Any;
  assert.deepEqual(film.layers.map((layer: Any) => layer.id), ["shot", "title-back", "subject", "title-front"]);
  assert.equal(film.layers[1].matte, "subject luma-inverted");
  const seen = (part: string) => film.comps[part].layers.filter((layer: Any) => !layer.hidden).map((layer: Any) => layer.id);
  assert.deepEqual(seen("title-back"), ["big"]);
  assert.deepEqual(seen("title-front"), ["plate", "small"]);
});
