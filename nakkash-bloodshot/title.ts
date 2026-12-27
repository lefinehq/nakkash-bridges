/**
 * Lays a nakkash scene, such as an imported title template, over a Bloodshot shot.
 *
 *   node title.ts title.json cut.json              # into a Bloodshot cut, as clear movies
 *   node title.ts title.json shot.mp4 -o film.mp4  # finished here, by nakkash
 *
 *   --at TIME           where the title starts: a frame of the film, 3s, or a marker of the cut (0)
 *   --set SLOT=VALUE    a word or a colour, as `nakkash slots` lists them; repeatable
 *   --drop LAYER        a layer to leave out, such as the template's own background; repeatable
 *   --behind LAYER      a layer that goes behind the subject; repeatable, needs --mask
 *   --mask FILE         the mask film of the subject (see SKILL.md)
 *   --as NAME           the title's name in the cut ("title"); laying it again replaces it
 *   -o FILE             the cut or the film to write (a cut is changed in place without it)
 */
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { type SceneDoc, checkScene, renderScene, toFrames } from "@nakkash/sdk";

type Fields = Record<string, unknown>;
type Layer = Fields & { id: string };
type Scene = Fields & { size: string; fps?: number; dur?: string | number; layers: Layer[] };
interface Clip extends Fields {
  id: string;
  src: string;
  track: number;
  at: number;
  in: number;
  duration: number;
}
interface Cut extends Fields {
  version: number;
  rate: string;
  size: [number, number];
  media: Record<string, unknown>;
  markers?: Record<string, number>;
  clips: Clip[];
}

export interface TitleOptions {
  at?: string | number;
  set?: Record<string, string>;
  drop?: string[];
  behind?: string[];
  mask?: string;
  as?: string;
}

const CLEAR = "#00000000";
/** The level, of 255, that the mask film of SKILL.md draws the subject at, and the stops that lift it to white. */
const MASK_WHITE = 143;
const MASK_STOPS = 1.87;

const size = (scene: Scene): [number, number] => {
  const [width, height] = (scene.size === "1080p" ? "1920x1080" : scene.size).split("x").map(Number);
  return [width!, height!];
};

/** `30`, `30000/1001` or `29.97` as frames a second. */
export function perSecond(rate: string | number): number {
  const [over, under = "1"] = String(rate).split("/");
  return Number(over) / Number(under);
}

const value = (scene: Scene, given: unknown): unknown => {
  if (typeof given !== "string" || !given.startsWith("$")) return given;
  const slot = (scene.slots as Record<string, unknown> | undefined)?.[given.slice(1)];
  return slot !== null && typeof slot === "object" ? Object.values(slot as Fields)[0] : slot;
};

/** How long the scene plays, in seconds. */
export function seconds(scene: Scene): number {
  const fps = scene.fps ?? 30;
  const dur = value(scene, scene.dur ?? "3s");
  // A slot holds the length as a number of seconds.
  return typeof dur === "number" && typeof scene.dur === "string" ? dur : toFrames(dur as string | number, fps) / fps;
}

/** The scene with its words set, its background clear and the layers in `drop` left out. */
export function clearScene(scene: Scene, options: TitleOptions): Scene {
  const known = new Set(scene.layers.map((layer) => layer.id));
  for (const id of [...(options.drop ?? []), ...(options.behind ?? [])]) {
    if (!known.has(id)) throw new Error(`the title has no layer "${id}"; it has ${[...known].join(", ")}`);
  }
  const slots = structuredClone((scene.slots ?? {}) as Record<string, unknown>);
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
  const layers = scene.layers.map((layer) => (options.drop?.includes(layer.id) ? { ...layer, hidden: true } : layer));
  return { ...scene, ...(scene.slots ? { slots } : {}), bg: CLEAR, layers };
}

/** The scene with only the layers for which `keep` holds; the rest still moves and cuts what it did. */
function only(scene: Scene, keep: (id: string) => boolean): Scene {
  return { ...scene, layers: scene.layers.map((layer) => (keep(layer.id) ? layer : { ...layer, hidden: true })) };
}

/** The title as what goes behind the subject, if anything does, and what goes in front of it. */
function parts(scene: Scene, options: TitleOptions): [name: string, part: Scene][] {
  const clear = clearScene(scene, options);
  const behind = new Set(options.behind);
  if (!behind.size) return [["front", clear]];
  if (!options.mask) throw new Error("--behind needs --mask, the mask film of the subject");
  return [
    ["back", only(clear, (id) => behind.has(id))],
    ["front", only(clear, (id) => !behind.has(id))],
  ];
}

/** Where `path` leads when a folder in it is a link, as `/tmp` is on macOS: `..` steps out of the real folder. */
const real = (path: string): string => (existsSync(path) ? realpathSync(path) : path);

const from = (folder: string, path: string): string => {
  const way = relative(real(folder), real(resolve(path)));
  return isAbsolute(way) ? way : way.replaceAll("\\", "/");
};

function render(scene: Scene, out: string, cwd: string, codec?: "prores"): void {
  const done = renderScene(scene as unknown as SceneDoc, { out, cwd, ...(codec ? { codec, videoQuality: "master" } : {}) });
  if (!done.ok) throw new Error(done.stderr.trim() || `could not render ${out}`);
  process.stdout.write(done.stdout);
}

/**
 * Lays the title into a Bloodshot cut: one clear movie, or two with the mask
 * between them, on tracks above the ones in use.
 */
export function intoCut(scene: Scene, sceneFolder: string, cutPath: string, cut: Cut, options: TitleOptions): Cut {
  const [width, height] = size(scene);
  if (cut.size[0] !== width || cut.size[1] !== height) {
    throw new Error(`the title is ${width}x${height} and the cut ${cut.size.join("x")}; render both at one size`);
  }
  const name = options.as ?? "title";
  const mine = (id: string) => id.startsWith(`${name}.`);
  const clips = cut.clips.filter((clip) => !mine(clip.id));
  const media = Object.fromEntries(Object.entries(cut.media).filter(([id]) => !mine(id)));

  const rate = perSecond(cut.rate);
  const at = Math.round(toFrames(cut.markers?.[String(options.at).replace(/^@/, "")] ?? options.at ?? 0, rate));
  const seen = clips.filter((clip) => clip.video !== false);
  const end = seen.reduce((last, clip) => Math.max(last, clip.at + clip.duration), 0);
  if (end && at >= end) throw new Error(`the title starts at frame ${at}, and the cut ends at ${end}`);
  const duration = Math.round(seconds(scene) * rate);
  const over = end ? Math.max(0, at + duration - end) : 0;

  const folder = dirname(cutPath);
  let track = clips.reduce((top, clip) => Math.max(top, clip.track), -1) + 1;
  /** Adds a clip; with `held`, its picture at the cut's end stays for the rest of the title. */
  const add = (part: string, file: string, fields: Fields = {}, held?: Fields) => {
    const id = `${name}.${part}`;
    media[id] = from(folder, file);
    const clip = { id, src: id, track: track++, at, in: 0, duration: held ? duration - over : duration, audio: false, ...fields };
    clips.push(clip);
    if (held) clips.push({ ...clip, id: `${id}.held`, at: end, in: clip.in + clip.duration, duration: over, ...held });
  };
  if (over) {
    const last = seen.filter((clip) => clip.at + clip.duration === end);
    // Only a clip at its own speed says by itself which of its pictures is the last.
    if (last.length !== 1 || (last[0]!.speed ?? "1") !== "1") {
      throw new Error(`the cut ends ${over} frames before the title does; make its last shot longer`);
    }
    const { fade_in: _, fade_out: __, ...shot } = last[0]!;
    clips.push({ ...shot, id: `${name}.shot.held`, at: end, in: shot.in + shot.duration - 1, duration: over, speed: "0", audio: false });
    process.stderr.write(`note: the shot holds its last picture for ${over} frames, until the title ends\n`);
  }
  for (const [part, picture] of parts(scene, options)) {
    const file = join(folder, `${name}-${part}.mov`);
    render(picture, file, sceneFolder, "prores");
    if (part === "back") {
      const matte = (clip: string) => ({ matte: { clip, mode: "luma", invert: true } });
      add("back", file, matte(`${name}.mask`), over ? matte(`${name}.mask.held`) : undefined);
      // The mask follows the shot from its first frame, not from the title's.
      const last = at + duration - over - 1;
      add("mask", options.mask!, { in: at, effects: [{ type: "grade", stops: MASK_STOPS }] }, over ? { in: last, speed: "0" } : undefined);
    } else add(part, file);
  }
  return { ...cut, media, clips };
}

/** What Bloodshot reads in a movie; `BLOODSHOT_BIN` names its program. */
function probe(path: string): { seconds: number; rate: number; size: [number, number] } {
  const bin = process.env.BLOODSHOT_BIN ?? "bloodshot";
  const ran = spawnSync(bin, ["project", "probe", resolve(path)], { encoding: "utf8" });
  if (ran.error) throw new Error(`cannot run "${bin}": ${ran.error.message}; set BLOODSHOT_BIN to Bloodshot's program`);
  const said = JSON.parse(ran.stdout.trim().split("\n").at(-1) || "{}") as Fields & { sources?: Fields[]; message?: string };
  const source = said.sources?.[0];
  if (!source) throw new Error(said.message ?? `cannot read ${path}`);
  return { seconds: Number(source.seconds), rate: perSecond(source.rate as string), size: source.display_size as [number, number] };
}

/** The whole film as one nakkash scene: the shot, held on its last frame if the title is longer, and the title. */
export function overShot(
  scene: Scene,
  folder: string,
  shot: { path: string; seconds: number; rate: number },
  options: TitleOptions,
): Scene {
  const [width, height] = size(scene);
  const fps = scene.fps ?? 30;
  const at = Math.round(toFrames(options.at ?? 0, fps));
  const length = Math.max(Math.round(shot.seconds * fps), at + Math.round(seconds(scene) * fps));
  const last = shot.seconds - 1 / shot.rate;
  const movie = (id: string, path: string, fields: Fields = {}): Layer => ({
    id,
    video: from(folder, path),
    box: [width, height],
    anim: { remap: [["0s", 0], [`${last}s`, last]] },
    ...fields,
  });
  const layers: Layer[] = [movie("shot", shot.path)];
  const comps = { ...((scene.comps ?? {}) as Fields) };
  let slots: unknown;
  for (const [part, picture] of parts(scene, options)) {
    // The title's own compositions read the film's slots, not the part's.
    slots = picture.slots;
    const { nakkash: _, comps: __, fonts: ___, ...comp } = picture;
    comps[`title-${part}`] = comp;
    const matte = part === "back" ? { matte: "subject luma-inverted" } : {};
    layers.push({ id: `title-${part}`, comp: `title-${part}`, at: "center center", offset: `${at}f`, ...matte });
    if (part === "back") {
      // From the mask film's light to its cover: lifted to white, then read as light.
      const levels = { levels: 1 / 2.2, "input-white": MASK_WHITE / 255 };
      layers.push(movie("subject", options.mask!, { hidden: true, fx: [levels] }));
    }
  }
  return {
    nakkash: scene.nakkash,
    size: scene.size,
    fps,
    dur: `${length}f`,
    bg: "#000000",
    ...(scene.fonts ? { fonts: scene.fonts } : {}),
    ...(slots ? { slots } : {}),
    comps,
    layers,
  } as Scene;
}

function main(argv: string[]): number {
  const names: string[] = [];
  const options: Required<Pick<TitleOptions, "set" | "drop" | "behind">> & TitleOptions = { set: {}, drop: [], behind: [] };
  let out: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith("-")) {
      names.push(arg);
      continue;
    }
    const given = argv[++i];
    if (given === undefined) throw new Error(`missing value for ${arg}`);
    if (arg === "--at") options.at = /^\d+$/.test(given) ? Number(given) : given;
    else if (arg === "--drop") options.drop.push(given);
    else if (arg === "--behind") options.behind.push(given);
    else if (arg === "--mask") options.mask = given;
    else if (arg === "--as") options.as = given;
    else if (arg === "-o" || arg === "--out") out = given;
    else if (arg === "--set" && given.includes("=")) {
      const cut = given.indexOf("=");
      options.set[given.slice(0, cut)] = given.slice(cut + 1);
    } else throw new Error(`cannot read ${arg} ${given}`);
  }
  const [titlePath, shotPath] = names;
  if (!titlePath || !shotPath || names.length > 2 || (!shotPath.endsWith(".json") && !out)) {
    process.stderr.write("usage: node title.ts title.json cut.json | shot.mp4 -o film.mp4\n  [--at TIME] [--set SLOT=VALUE] [--drop LAYER] [--behind LAYER --mask FILE] [--as NAME] [-o FILE]\n");
    return 2;
  }
  for (const path of [titlePath, shotPath, options.mask]) if (path && !existsSync(path)) throw new Error(`there is no file ${path}`);
  const scene = JSON.parse(readFileSync(titlePath, "utf8")) as Scene;
  const folder = dirname(resolve(titlePath));

  if (shotPath.endsWith(".json")) {
    if (process.platform !== "darwin") {
      throw new Error("clear movies for a cut are ProRes, which nakkash writes on macOS only; give the shot itself and -o film.mp4 instead");
    }
    const target = resolve(out ?? shotPath);
    if (dirname(target) !== dirname(resolve(shotPath))) throw new Error("write the cut beside the one it was made from; its files are named from there");
    const cut = JSON.parse(readFileSync(shotPath, "utf8")) as Cut;
    writeFileSync(target, `${JSON.stringify(intoCut(scene, folder, target, cut, options), null, 2)}\n`);
    process.stdout.write(`${target}\n`);
    return 0;
  }

  const shot = probe(shotPath);
  const [width, height] = size(scene);
  if (shot.size[0] !== width || shot.size[1] !== height) {
    throw new Error(`the title is ${width}x${height} and the shot ${shot.size.join("x")}; render both at one size`);
  }
  const film = overShot(scene, folder, { path: shotPath, ...shot }, options);
  const check = checkScene(film as unknown as SceneDoc, { json: false, cwd: folder });
  process.stdout.write(check.stdout + check.stderr);
  render(film, resolve(out!), folder);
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
