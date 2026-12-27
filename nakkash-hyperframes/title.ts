/**
 * Draws a nakkash scene, such as an imported title template, into a HyperFrames project:
 * a composition of its own, whose frames are clear pictures at the rate of the film.
 *
 *   node title.ts title.json path/to/project
 *
 *   --as NAME           the composition's name ("title"); drawing it again replaces it
 *   --at SECONDS        where it starts, for the line to paste (0)
 *   --set SLOT=VALUE    a word or a colour, as `nakkash slots` lists them; repeatable
 *   --drop LAYER        a layer to leave out, such as the template's own background; repeatable
 *   --only LAYER        draw this layer and no other; repeatable
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { type SceneDoc, renderScene, toFrames } from "@nakkash/sdk";

type Fields = Record<string, unknown>;
type Layer = Fields & { id: string };
type Scene = Fields & { size: string; fps?: number; dur?: string | number; layers: Layer[] };

export interface TitleOptions {
  set?: Record<string, string>;
  drop?: string[];
  only?: string[];
}

/** The pictures of a title: for each frame, the number of the picture that shows it. */
export interface Drawn {
  size: [number, number];
  fps: number;
  frames: number[];
  words: string;
}

const CLEAR = "#00000000";
const MADE_HERE = "Made by nakkash-hyperframes";

const size = (scene: Scene): [number, number] => {
  const [width, height] = (scene.size === "1080p" ? "1920x1080" : scene.size).split("x").map(Number);
  return [width!, height!];
};

const slotOf = (scene: Scene, given: unknown): unknown => {
  if (typeof given !== "string" || !given.startsWith("$")) return given;
  const slot = (scene.slots as Fields | undefined)?.[given.slice(1)];
  return slot !== null && typeof slot === "object" ? Object.values(slot as Fields)[0] : slot;
};

/** The scene with its words set, its background clear, and only the layers asked for. */
export function clearScene(scene: Scene, options: TitleOptions): Scene {
  const known = new Set(scene.layers.map((layer) => layer.id));
  for (const id of [...(options.drop ?? []), ...(options.only ?? [])]) {
    if (!known.has(id)) throw new Error(`the title has no layer "${id}"; it has ${[...known].join(", ")}`);
  }
  const slots = structuredClone((scene.slots ?? {}) as Fields);
  for (const [name, given] of Object.entries(options.set ?? {})) {
    if (!(name in slots)) throw new Error(`the title has no slot "${name}"; it has ${Object.keys(slots).join(", ") || "none"}`);
    const slot = slots[name];
    const kind = slot !== null && typeof slot === "object" ? ["text", "color"].find((key) => key in slot) : undefined;
    if (slot !== null && typeof slot === "object" && !kind) throw new Error(`"${name}" takes no word or colour; change it with nakkash edit`);
    // A shell writes a new line as \n.
    const word = given.replaceAll("\\n", "\n");
    slots[name] = kind ? { ...(slot as Fields), [kind]: word } : word;
  }
  // Left out by hiding it: other layers may move with it or be cut by it.
  const out = (id: string) => options.drop?.includes(id) || (options.only?.length && !options.only.includes(id));
  const layers = scene.layers.map((layer) => (out(layer.id) ? { ...layer, hidden: true } : layer));
  return { ...scene, ...(scene.slots ? { slots } : {}), bg: CLEAR, layers };
}

/** How long the scene plays, in seconds. */
export function secondsOf(scene: Scene): number {
  const fps = scene.fps ?? 30;
  const dur = slotOf(scene, scene.dur ?? "3s");
  // A slot holds the length as a number of seconds.
  return typeof dur === "number" && typeof scene.dur === "string" ? dur : toFrames(dur as string | number, fps) / fps;
}

/** The same scene drawn at another rate: its movement keeps its own times, and is seen at those of the film. */
export function atRate(scene: Scene, fps: number): Scene {
  const own = scene.fps ?? 30;
  if (Math.abs(own - fps) < 0.001) return scene;
  const { nakkash, comps, fonts, roles: _, ...whole } = scene;
  // A composition without a rate follows the scene's, and may count its times in frames.
  const inner = Object.fromEntries(Object.entries((comps ?? {}) as Record<string, Fields>).map(([id, comp]) => [id, { fps: own, ...comp }]));
  return {
    nakkash,
    size: scene.size,
    fps,
    dur: `${Math.max(1, Math.round(secondsOf(scene) * fps))}f`,
    bg: scene.bg,
    ...(fonts ? { fonts } : {}),
    ...(scene.slots ? { slots: scene.slots } : {}),
    comps: { ...inner, "title-whole": { ...whole, fps: own } },
    layers: [{ id: "title-layer", comp: "title-whole", at: "center center" }],
  } as Scene;
}

/** The words the scene draws, for a screen reader and for whoever reads the project. */
export function words(scene: Scene): string {
  const comps = (scene.comps ?? {}) as Record<string, { layers?: Layer[] }>;
  const said: string[] = [];
  const read = (layers: Layer[], inside: string[]) => {
    for (const layer of layers) {
      if (layer.hidden) continue;
      const text = slotOf(scene, layer.text);
      if (typeof text === "string" && text.trim()) said.push(text.replace(/\s+/g, " ").trim());
      const comp = layer.comp;
      if (typeof comp === "string" && !inside.includes(comp)) read(comps[comp]?.layers ?? [], [...inside, comp]);
    }
  };
  read(scene.layers, []);
  return [...new Set(said)].join(" ");
}

/** Keeps one picture of each run of equal ones, and says which picture each frame shows. */
export function keepDifferent(folder: string): number[] {
  const first = new Map<string, number>();
  return readdirSync(folder)
    .filter((file) => file.endsWith(".png"))
    .sort()
    .map((file, frame) => {
      const path = join(folder, file);
      const hash = createHash("sha256").update(readFileSync(path)).digest("hex");
      const same = first.get(hash);
      if (same !== undefined) rmSync(path);
      else first.set(hash, frame);
      return same ?? frame;
    });
}

/** Draws the scene as clear pictures into `folder`, which it replaces once they are all there. */
function draw(scene: Scene, fps: number, sceneFolder: string, folder: string): Drawn {
  mkdirSync(dirname(folder), { recursive: true });
  const fresh = mkdtempSync(join(dirname(folder), ".nakkash-"));
  try {
    const done = renderScene(atRate(scene, fps) as unknown as SceneDoc, { out: fresh, cwd: sceneFolder });
    if (!done.ok) throw new Error(done.stderr.trim() || "nakkash could not draw the title");
    const frames = keepDifferent(fresh);
    rmSync(folder, { recursive: true, force: true });
    renameSync(fresh, folder);
    return { size: size(scene), fps, frames, words: words(scene) };
  } finally {
    rmSync(fresh, { recursive: true, force: true });
  }
}

const quoted = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
const decimal = (count: number) => String(Number(count.toFixed(4)));

/** The composition file: a canvas that shows the picture of the time HyperFrames asks for. */
export function composition(name: string, pictures: string, title: Drawn): string {
  const [width, height] = title.size;
  return `<!-- ${MADE_HERE}: run title.ts again instead of editing this file. -->
<template>
  <style>
    #root { position: absolute; inset: 0; }
    #root canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
  </style>
  <div id="root" data-composition-id="${name}" data-width="${width}" data-height="${height}" data-duration="${decimal(title.frames.length / title.fps)}" data-no-timeline>
    <canvas width="${width}" height="${height}" role="img" aria-label="${quoted(title.words)}"></canvas>
  </div>
  <script>
    const fps = ${title.fps};
    // The picture each frame shows; equal frames share one.
    const frames = ${JSON.stringify(title.frames)};
    const host = document.querySelector('[data-composition-id="${name}"]');
    const canvas = host.querySelector("canvas");
    const pen = canvas.getContext("2d");
    const loaded = new Map();
    const load = (picture) => {
      if (!loaded.has(picture)) {
        const image = new Image();
        image.src = "${pictures}/frame-" + String(picture).padStart(5, "0") + ".png";
        const ready = image.decode().then(() => image, () => { throw new Error("cannot load " + image.src); });
        // Told when it is drawn, not while it is only fetched ahead.
        ready.catch(() => {});
        loaded.set(picture, ready);
      }
      return loaded.get(picture);
    };
    window.__hyperframes.registerFrameSource({
      element: host,
      ready: load(frames[0]),
      render: async (time) => {
        const frame = Math.max(0, Math.min(frames.length - 1, Math.floor(time * fps + 0.001)));
        const near = new Set(frames.slice(Math.max(0, frame - 1), frame + 9));
        near.forEach(load);
        const image = await load(frames[frame]);
        pen.clearRect(0, 0, canvas.width, canvas.height);
        pen.drawImage(image, 0, 0);
        for (const picture of loaded.keys()) if (!near.has(picture)) loaded.delete(picture);
      },
    });
  </script>
</template>
`;
}

/** The line that shows the composition in \`index.html\` or in another one. */
export function mount(name: string, file: string, at: number, title: Drawn): string {
  const [width, height] = title.size;
  return `<div id="${name}" data-composition-id="${name}" data-composition-src="${file}" data-start="${decimal(at)}" data-duration="${decimal(title.frames.length / title.fps)}" data-track-index="1" data-track-kind="graphics" data-width="${width}" data-height="${height}" data-no-timeline></div>`;
}

/** What the film's own first tag says of its size and frame rate. */
export function filmOf(html: string): { size?: string; fps: number } {
  const tag = html.replace(/<!--[\s\S]*?-->/g, "").match(/<[a-z][^>]*\sdata-composition-id=[^>]*>/i)?.[0] ?? "";
  const read = (name: string) => tag.match(new RegExp(`\\s${name}=["']?([^"'\\s>]+)`))?.[1];
  const [over, under = "1"] = (read("data-fps") ?? "30").split("/");
  const [width, height] = [read("data-width"), read("data-height")];
  return { ...(width && height ? { size: `${width}x${height}` } : {}), fps: Number(over) / Number(under) };
}

function main(argv: string[]): number {
  const names: string[] = [];
  const options: Required<TitleOptions> = { set: {}, drop: [], only: [] };
  let name = "title";
  let at = 0;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith("-")) {
      names.push(arg);
      continue;
    }
    const given = argv[++i];
    if (given === undefined) throw new Error(`missing value for ${arg}`);
    if (arg === "--drop") options.drop.push(given);
    else if (arg === "--only") options.only.push(given);
    else if (arg === "--as" && /^[a-z][a-z0-9-]*$/.test(given)) name = given;
    else if (arg === "--at" && Number(given.replace(/s$/, "")) >= 0) at = Number(given.replace(/s$/, ""));
    else if (arg === "--set" && given.includes("=")) {
      const cut = given.indexOf("=");
      options.set[given.slice(0, cut)] = given.slice(cut + 1);
    } else throw new Error(`cannot read ${arg} ${given}${arg === "--as" ? "; a name is small letters, digits and -" : ""}`);
  }
  const [scenePath, project] = names;
  if (!scenePath || !project || names.length > 2) {
    process.stderr.write("usage: node title.ts title.json path/to/project\n  [--as NAME] [--at SECONDS] [--set SLOT=VALUE] [--drop LAYER] [--only LAYER]\n");
    return 2;
  }
  if (!existsSync(scenePath)) throw new Error(`there is no file ${scenePath}`);
  const index = join(project, "index.html");
  if (!existsSync(index)) throw new Error(`${project} is not a HyperFrames project: it has no index.html`);
  const config = join(project, "hyperframes.json");
  const paths = existsSync(config) ? (JSON.parse(readFileSync(config, "utf8")).paths ?? {}) : {};
  const file = join(paths.blocks ?? "compositions", `${name}.html`).replaceAll("\\", "/");
  const pictures = join(paths.assets ?? "assets", name).replaceAll("\\", "/");
  const target = join(project, file);
  const mine = existsSync(target) && readFileSync(target, "utf8").includes(MADE_HERE);
  if (!mine) {
    for (const taken of [file, pictures]) {
      if (existsSync(join(project, taken))) throw new Error(`the project already has a ${taken} that was not made here; choose another name with --as`);
    }
  }

  const scene = clearScene(JSON.parse(readFileSync(scenePath, "utf8")) as Scene, options);
  const film = filmOf(readFileSync(index, "utf8"));
  if (film.size && film.size !== size(scene).join("x")) {
    process.stderr.write(`note: the title is ${size(scene).join("x")} and the film ${film.size}; the title is shown whole, in the middle\n`);
  }
  const title = draw(scene, film.fps, dirname(resolve(scenePath)), resolve(project, pictures));
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, composition(name, pictures, title));

  const kept = new Set(title.frames).size;
  process.stdout.write(`${relative(".", target)}: ${title.frames.length} frames, ${kept} pictures in ${pictures}\n`);
  if (!mine) process.stdout.write(`paste it last inside the root of index.html:\n${mount(name, file, at, title)}\n`);
  return 0;
}

// A skill is often installed as a link, so the paths are compared as the files they lead to.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (error) {
    process.stderr.write(`title.ts: ${(error as Error).message}\n`);
    process.exit(2);
  }
}
