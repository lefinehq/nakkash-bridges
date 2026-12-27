// node --test title.test.ts   (needs neither program)
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { atRate, clearScene, composition, filmOf, keepDifferent, mount, words } from "./title.ts";

type Any = any;
const scene = () => ({
  nakkash: 1,
  size: "1920x1080",
  fps: 25,
  dur: "$length",
  bg: "$paper",
  roles: {},
  fonts: ["fonts"],
  slots: { title: { text: "NEW" }, paper: { color: [0, 0, 0, 1] }, length: { number: 4 } },
  comps: { card: { size: "100x100", dur: "50f", layers: [{ id: "name", text: "Ada \n Byron" }] } },
  layers: [{ id: "plate", rect: "1920x1080" }, { id: "big", text: "$title" }, { id: "in", comp: "card", matte: "plate alpha" }],
});

test("the background goes, and a layer left out still cuts the others", () => {
  const clear = clearScene(scene(), { drop: ["plate"], set: { title: "one\\ntwo" } }) as Any;
  assert.equal(clear.bg, "#00000000");
  assert.equal(clear.layers[0].hidden, true);
  assert.equal(clear.slots.title.text, "one\ntwo");
  const one = clearScene(scene(), { only: ["big"] }) as Any;
  assert.deepEqual(one.layers.filter((layer: Any) => !layer.hidden).map((layer: Any) => layer.id), ["big"]);
});

test("names that are not there are refused with those that are", () => {
  assert.throws(() => clearScene(scene(), { set: { headline: "x" } }), /no slot "headline"; it has title, paper, length/);
  assert.throws(() => clearScene(scene(), { only: ["sky"] }), /no layer "sky"; it has plate, big, in/);
  assert.throws(() => clearScene(scene(), { set: { length: "9" } }), /takes no word or colour/);
});

test("the words are read through slots and compositions, without what is hidden", () => {
  assert.equal(words(scene()), "NEW Ada Byron");
  assert.equal(words(clearScene(scene(), { drop: ["in"] })), "NEW");
});

test("a title at another rate keeps its own times", () => {
  assert.equal(atRate(scene(), 25).comps && (atRate(scene(), 25).layers[0] as Any).id, "plate");
  const film = atRate(scene(), 30) as Any;
  assert.deepEqual([film.fps, film.dur], [30, "120f"]);
  assert.equal(film.comps["title-whole"].fps, 25);
  // Its 50 frames are two seconds, whatever the film counts.
  assert.equal(film.comps.card.fps, 25);
  // Compositions read the slots of the scene; the roles are the scene's alone.
  assert.ok(film.slots.title && !("roles" in film.comps["title-whole"]));
});

test("equal pictures are kept once", () => {
  const folder = mkdtempSync(join(tmpdir(), "pictures-"));
  ["a", "a", "b", "a", "c"].forEach((data, frame) => writeFileSync(join(folder, `frame-0000${frame}.png`), data));
  assert.deepEqual(keepDifferent(folder), [0, 0, 2, 0, 4]);
  assert.deepEqual(readdirSync(folder).sort(), ["frame-00000.png", "frame-00002.png", "frame-00004.png"]);
  rmSync(folder, { recursive: true });
});

const drawn = { size: [1920, 1080] as [number, number], fps: 30, frames: [0, 0, 2, 3], words: 'A "B" <C>' };

test("the film's size and rate are read from its first composition", () => {
  assert.deepEqual(filmOf('<!-- <i data-composition-id="x" data-fps="9"> --><div\n data-composition-id="main" data-width="1080"\n data-height="1920" data-fps="30000/1001">'), { size: "1080x1920", fps: 30000 / 1001 });
  assert.deepEqual(filmOf("<div data-composition-id=main></div><p data-composition-id=b data-fps=60>"), { fps: 30 });
});

test("the line to paste says where the title is and how long it lasts", () => {
  const line = mount("big", "compositions/big.html", 1.5, { ...drawn, frames: Array(100).fill(0) });
  assert.match(line, /data-composition-src="compositions\/big.html" data-start="1.5" data-duration="3.3333"/);
});

test("the composition draws the picture of the time asked for", async () => {
  const html = composition("big", "assets/big", drawn);
  assert.match(html, /aria-label="A &quot;B&quot; &lt;C>"/);
  const shown: string[] = [];
  let source: Any;
  class Picture {
    src = "";
    decode = async () => {};
  }
  const pen = { clearRect() {}, drawImage: (image: Picture) => shown.push(image.src) };
  const host = { querySelector: () => ({ width: 1920, height: 1080, getContext: () => pen }) };
  const window = { __hyperframes: { registerFrameSource: (given: Any) => (source = given) } };
  const script = html.match(/<script>([\s\S]*)<\/script>/)![1]!;
  new Function("document", "window", "Image", script)({ querySelector: () => host }, window, Picture);
  await source.ready;
  assert.equal(source.element, host);
  // Before, at the edge of a frame as a float has it, out of order, and after the end.
  for (const time of [0, 0.0999999, 2 / 30, 1 / 30, 9]) await source.render(time);
  assert.deepEqual(shown.map((src) => Number(src.slice(-9, -4))), [0, 3, 2, 0, 3]);
  assert.equal(shown[0], "assets/big/frame-00000.png");
});
