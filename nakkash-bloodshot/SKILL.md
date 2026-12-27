---
name: nakkash-bloodshot
description: Puts a title, lower third or template made in After Effects, Premiere, Final Cut, Motion or DaVinci Resolve over a 3D shot made in Bloodshot, in front of the subject or behind it, with no editor installed. Use when a Bloodshot film needs designed titles, when the user has an .aep, .mogrt or other project and a Bloodshot shot.
license: Apache-2.0 OR MIT
---

# Designed titles over a Bloodshot shot

[Bloodshot](https://github.com/anomalyco/bloodshot) makes the shot: 3D, light, simulation. [nakkash](https://github.com/lefinehq/nakkash) opens the project a designer made and draws its titles with their own type, timing and easing. `title.ts`, in this folder, joins them.

## Set up

- nakkash 1.1 or newer: `nakkash --version`, or see its [install page](https://github.com/lefinehq/nakkash/blob/main/docs/guide/install.md).
- Bloodshot. If it is not on the PATH, set `BLOODSHOT_BIN` to its program: `./scripts/bloodshot` of a checkout works.
- Node 22.18 or newer, and `npm install` in this folder.

## The order of work

1. **Open the project.** `nakkash inspect project.aep` lists its compositions. Then import one:
   ```sh
   nakkash import project.aep --comp "Title 10" --font /full/path/to/fonts -o title.json
   ```
   Read the report: it names each font that is missing and each thing it left out. Give `--font` a full path.
2. **Look at it** before you change it: `nakkash render title.json --sheet title.png`.
3. **See what it takes.** `nakkash slots title.json` lists the words and colours. Keep new words about as long as the old ones.
4. **Find its background.** A background colour goes by itself. A full-frame rectangle or picture does not: name it with `--drop`.
5. **Make the shot** at the title's size. Leave quiet space where the words land, and let the camera settle before they are read.
6. **Lay the title over it**, as below, and look at the frames.

## Two ways to finish

**In Bloodshot**, when the cut goes on there. Start a cut and lay the title into it:

```sh
bloodshot project init shot.mp4 -o cut.json --rate 30 --size 1920x1080
node title.ts title.json cut.json --at 12 --set title="RAW" --set accent="#F2A85C"
bloodshot project render cut.json -o film.mp4
```

The title arrives as a clear movie on the tracks above, named `title.front`. Run the line again after a change and it is replaced; `--as` gives a second title its own name. The clear movie is ProRes 4444, which nakkash writes on macOS only.

**In nakkash**, on macOS and Linux, when this is the last step:

```sh
node title.ts title.json shot.mp4 -o film.mp4 --at 12 --set title="RAW"
```

Either way, a shot that ends before the title holds its last picture.

`bloodshot project render` needs a Bloodshot checkout: the program of release 0.1.1 stops there with `cannot run …/scripts/bloodshot`. Use the second way with it.

## A word behind the subject

This is what makes the two look like one film. It needs a mask: the same shot, from the same camera, with the subject white on black. Copy the film's source and change only this:

- the namespace, so that both can be built;
- `environment: v(0.0, 0.0, 0.0), exposure: 1.0`, no lights, no grade;
- leave out the floor and everything else that is behind the word;
- give the subject this material, and nothing brighter, or its edges turn jagged:
  ```blood
  bloodshot.Material3D { albedo: v(0.0, 0.0, 0.0), roughness: 1.0, emission: v(0.25, 0.25, 0.25) }
  ```

Render it with the shot's own size, `--fps` and `--set` values, then name the layers that go behind:

```sh
node title.ts title.json cut.json --behind big-word --mask mask.mp4
```

Put the biggest word behind and keep the ones that must be read in front. A word that loses a whole letter behind the subject is no longer that word: move it or choose another.

## What to check

- A frame while the title enters, one while it is read and one while it leaves.
- At full size, the subject's edge against the word behind it: smooth, with no dark rim.
- Words are readable over the brightest and the darkest part of the shot. `nakkash check` cannot see that a title is over a movie.
- Letters that fade look brighter on their way in Bloodshot than in nakkash or the editor, since Bloodshot blends in linear light. Once they are there, the two look the same.

## Rights

A template's licence covers what may be made with it. The film is usually allowed, passing on the project file is usually not: never put it in a public folder. Name the template and its source in the handover.
