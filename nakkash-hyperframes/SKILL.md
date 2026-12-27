---
name: nakkash-hyperframes
description: Puts a title, lower third, call-out or template made in After Effects, Premiere, Final Cut, Motion or DaVinci Resolve into a HyperFrames video, as a composition of its own, with no editor installed. Use when a HyperFrames film needs designed titles, when the user has an .aep, .mogrt, .prproj or other project and a HyperFrames project.
license: Apache-2.0 OR MIT
---

# Designed titles in a HyperFrames film

[HyperFrames](https://github.com/heygen-com/hyperframes) renders HTML to video. [nakkash](https://github.com/lefinehq/nakkash) opens the project a designer made and draws it with its own type, timing and easing. `title.ts`, in this folder, joins them: the title becomes a composition of the film, which you mount, move and trim like any other.

## Set up

- nakkash 1.1 or newer: `nakkash --version`, or see its [install page](https://github.com/lefinehq/nakkash/blob/main/docs/guide/install.md).
- A HyperFrames project. For the film itself, follow the `/hyperframes` skill.
- Node 22.18 or newer (HyperFrames asks for 22.19), and `npm install` in this folder.

## The order of work

1. **Open the project.** `nakkash inspect project.aep` lists its compositions. Then import one:
   ```sh
   nakkash import project.aep --comp "Title 10" --font /full/path/to/fonts -o title.json
   ```
   Read the report: it names each font that is missing and each thing it left out. Give `--font` a full path.
2. **Look at it** before you change it: `nakkash render title.json --sheet title.png`.
3. **See what it takes.** `nakkash slots title.json` lists the words and colours. Keep new words about as long as the old ones.
4. **Find its background.** A background colour goes by itself. A full-frame rectangle or picture does not: name it with `--drop`. `nakkash at title.json 3s` lists the layers and where they are at 3 seconds.
5. **Draw it into the film:**
   ```sh
   node title.ts title.json path/to/project --as intro-title --at 1 --set title="RAW" --set accent="#F2A85C"
   ```
6. **Paste the line it prints** last inside the root of `index.html`, or where the title belongs. What comes later is in front.
7. `npx hyperframes check`, then `npx hyperframes snapshot --at 1.5,3,6`, and look at the frames.

## What you get

- `compositions/intro-title.html`, a composition that shows one picture a frame, and those pictures in `assets/intro-title/`. Equal frames share one picture.
- The title is drawn at the film's frame rate (`data-fps`), so a 25 fps template moves smoothly in a 30 fps film. After a change of `data-fps`, run the command again.
- Move the title with `data-start`, end it early with `data-duration`, skip its beginning with `data-playback-start`. Past its end it holds its last picture.
- The words and colours are drawn, not HTML. To change them, run the command again with the same `--as`: the pictures are replaced and the line in `index.html` stays. Give every `--set` again, since each run starts from `title.json`.
- Nothing plays but the pictures: a sound in the template is left out. Add it as an `<audio>`.

Do not rebuild the title in GSAP to make it editable. Most templates move letter by letter and cut layers with each other, and a rebuilt one is no longer the designer's.

## Something between the words

This is what makes the title part of the film. Draw it in two halves and mount your own element between them:

```sh
node title.ts title.json path/to/project --as title-back --only big-word
node title.ts title.json path/to/project --as title-front --drop big-word
```

Put the biggest word behind and keep the ones that must be read in front. A word that loses a whole letter is no longer that word: move the element or make it smaller.

## What to check

- A frame while the title enters, one while it is read and one while it leaves.
- Words are readable over the brightest and the darkest part of the film. `hyperframes check` measures contrast on HTML text only, not on these words.
- `canvas_content_at_edge` means that the title touches the edge of the frame. Some are designed to; look at the frame and decide.
- The title has the film's size, or the same shape. Another shape is shown whole, in the middle; a small title in a 4K film is soft.

## Rights

A template's licence covers what may be made with it. The film is usually allowed, passing on the project file is usually not: never put it in the HyperFrames project, whose files go along when it is published. The drawn pictures are in there too, so read the licence before you share the project itself. Name the template and its source in the handover.
