/**
 * Draws a nakkash scene, such as an imported title template, into a Remotion project:
 * a component whose frames are clear pictures in `public`.
 *
 *   node title.ts title.json path/to/project
 *
 *   --as NAME           the title's name ("title"); drawing it again replaces it
 *   --fps RATE          the frame rate of the video (the title's own)
 *   --at SECONDS        where it starts, for the lines to paste (0)
 *   --src FOLDER        where the component goes ("src", or "remotion" when there is no "src")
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
const MADE_HERE = "Made by nakkash-remotion";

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

const decimal = (count: number) => String(Number(count.toFixed(4)));

/** `big-word` as `BigWord`, the name of its component. */
export const componentName = (name: string): string => name.replace(/(^|-)(.)/g, (_, __, letter: string) => letter.toUpperCase());

/** The component file: the picture of the current frame, with the next ones fetched ahead in the preview. */
export function component(name: string, title: Drawn, typed: boolean): string {
  const number = typed ? ": number" : "";
  return `// ${MADE_HERE}: run title.ts again instead of editing this file.
import { useEffect } from "react";
import { getRemotionEnvironment, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

const titleFps = ${title.fps};
// The picture each frame shows; equal frames share one.
const frames = ${JSON.stringify(title.frames)};

const picture = (frame${number}) => {
  const shown = frames[Math.max(0, Math.min(frames.length - 1, frame))];
  return staticFile("${name}/frame-" + String(shown).padStart(5, "0") + ".png");
};

export const ${componentName(name)} = () => {
  const { fps } = useVideoConfig();
  const frame = Math.floor((useCurrentFrame() / fps) * titleFps + 0.001);

  useEffect(() => {
    if (getRemotionEnvironment().isRendering) return;
    const ahead = [1, 2, 3, 4, 5, 6, 7, 8].map((next) => {
      const image = new Image();
      image.src = picture(frame + next);
      image.decode().catch(() => {});
      return image;
    });
    return () => {
      ahead.length = 0;
    };
  }, [frame]);

  return (
    <Img
      src={picture(frame)}
      alt={${JSON.stringify(title.words)}}
      style={{ position: "absolute", width: "100%", height: "100%", objectFit: "contain" }}
    />
  );
};
`;
}

/** The lines that show the component in a composition. */
export function mount(name: string, at: number, title: Drawn): string {
  const Name = componentName(name);
  return `import { ${Name} } from "./${Name}";
const { fps } = useVideoConfig();
<Sequence name="${Name}" from={${decimal(at)} * fps} durationInFrames={${decimal(title.frames.length / title.fps)} * fps} premountFor={1 * fps}><${Name} /></Sequence>`;
}

function main(argv: string[]): number {
  const names: string[] = [];
  const options: Required<TitleOptions> = { set: {}, drop: [], only: [] };
  let name = "title";
  let at = 0;
  let rate: number | undefined;
  let source: string | undefined;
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
    else if (arg === "--src") source = given;
    else if (arg === "--fps" && Number(given) > 0) rate = Number(given);
    else if (arg === "--as" && /^[a-z][a-z0-9-]*$/.test(given)) name = given;
    else if (arg === "--at" && Number(given.replace(/s$/, "")) >= 0) at = Number(given.replace(/s$/, ""));
    else if (arg === "--set" && given.includes("=")) {
      const cut = given.indexOf("=");
      options.set[given.slice(0, cut)] = given.slice(cut + 1);
    } else throw new Error(`cannot read ${arg} ${given}${arg === "--as" ? "; a name is small letters, digits and -" : ""}`);
  }
  const [scenePath, project] = names;
  if (!scenePath || !project || names.length > 2) {
    process.stderr.write("usage: node title.ts title.json path/to/project\n  [--as NAME] [--fps RATE] [--at SECONDS] [--src FOLDER] [--set SLOT=VALUE] [--drop LAYER] [--only LAYER]\n");
    return 2;
  }
  if (!existsSync(scenePath)) throw new Error(`there is no file ${scenePath}`);
  const manifest = join(project, "package.json");
  if (!existsSync(manifest) || !/"remotion"\s*:/.test(readFileSync(manifest, "utf8"))) {
    throw new Error(`${project} is not a Remotion project: its package.json does not name remotion`);
  }
  const typed = existsSync(join(project, "tsconfig.json"));
  source ??= !existsSync(join(project, "src")) && existsSync(join(project, "remotion")) ? "remotion" : "src";
  const file = join(source, `${componentName(name)}.${typed ? "tsx" : "jsx"}`).replaceAll("\\", "/");
  const pictures = `public/${name}`;
  const target = join(project, file);
  const mine = existsSync(target) && readFileSync(target, "utf8").includes(MADE_HERE);
  if (!mine) {
    for (const taken of [file, pictures]) {
      if (existsSync(join(project, taken))) throw new Error(`the project already has a ${taken} that was not made here; choose another name with --as`);
    }
  }

  const scene = clearScene(JSON.parse(readFileSync(scenePath, "utf8")) as Scene, options);
  const title = draw(scene, rate ?? scene.fps ?? 30, dirname(resolve(scenePath)), resolve(project, pictures));
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, component(name, title, typed));

  const kept = new Set(title.frames).size;
  process.stdout.write(`${relative(".", target)}: ${title.frames.length} frames, ${kept} pictures in ${pictures}\n`);
  if (!mine) process.stdout.write(`show it last in the composition:\n${mount(name, at, title)}\n`);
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
