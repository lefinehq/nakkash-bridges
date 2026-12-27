// node --test title.test.ts   (needs neither program)
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { atRate, clearScene, component, componentName, keepDifferent, mount, words } from "./title.ts";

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

test("the lines to paste say where the title is and how long it lasts", () => {
  assert.equal(componentName("big-word"), "BigWord");
  const lines = mount("big-word", 1.5, { ...drawn, frames: Array(100).fill(0) });
  assert.match(lines, /import \{ BigWord \} from "\.\/BigWord"/);
  assert.match(lines, /from=\{1.5 \* fps\} durationInFrames=\{3.3333 \* fps\}/);
});

test("the component shows the picture of the frame, at any rate of the film", () => {
  const code = component("big", drawn, false);
  assert.match(code, /alt=\{"A \\"B\\" <C>"\}/);
  const body = code.slice(code.indexOf("const titleFps"), code.indexOf("useEffect(() =>")).replace("export ", "");
  const seen = (frame: number, fps: number) =>
    new Function("useVideoConfig", "useCurrentFrame", "staticFile", `${body} return picture(frame); }; return Big();`)(() => ({ fps }), () => frame, (path: string) => path);
  assert.equal(seen(0, 30), "big/frame-00000.png");
  assert.deepEqual([0, 1, 2, 3, 99].map((frame) => Number(seen(frame, 30).slice(-9, -4))), [0, 0, 2, 3, 3]);
  assert.deepEqual([3, 4, 5, 6].map((frame) => Number(seen(frame, 60).slice(-9, -4))), [0, 2, 2, 3]);
});

test("a project without TypeScript gets a component without types", () => {
  assert.match(component("big", drawn, true), /\(frame: number\)/);
  assert.match(component("big", drawn, false), /\(frame\) =>/);
});
