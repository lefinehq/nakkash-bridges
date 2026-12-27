---
name: nakkash-remotion
description: Puts a title, lower third, call-out or template made in After Effects, Premiere, Final Cut, Motion or DaVinci Resolve into a Remotion video, as a React component, with no editor installed. Use when a Remotion video needs designed titles, when the user has an .aep, .mogrt, .prproj or other project and a Remotion project.
license: Apache-2.0 OR MIT
---

# Designed titles in a Remotion video

[Remotion](https://github.com/remotion-dev/remotion) makes videos in React. [nakkash](https://github.com/lefinehq/nakkash) opens the project a designer made and draws it with its own type, timing and easing. `title.ts`, in this folder, joins them: the title becomes a component you put in a `<Sequence>`.

Remotion is free for individuals and for companies of up to 3 people. Larger ones need a [company licence](https://www.remotion.dev/docs/license): tell the user before you start a new project with it.

## Set up

- nakkash 1.1 or newer: `nakkash --version`, or see its [install page](https://github.com/lefinehq/nakkash/blob/main/docs/guide/install.md).
- A Remotion 4 project. It needs no package more.
- Node 22.18 or newer, and `npm install` in this folder.

## The order of work

1. **Open the project.** `nakkash inspect project.aep` lists its compositions. Then import one:
   ```sh
   nakkash import project.aep --comp "Title 10" --font /full/path/to/fonts -o title.json
   ```
   Read the report: it names each font that is missing and each thing it left out. Give `--font` a full path.
2. **Look at it** before you change it: `nakkash render title.json --sheet title.png`.
3. **See what it takes.** `nakkash slots title.json` lists the words and colours. Keep new words about as long as the old ones.
4. **Find its background.** A background colour goes by itself. A full-frame rectangle or picture does not: name it with `--drop`. `nakkash at title.json 3s` lists the layers and where they are at 3 seconds.
5. **Draw it into the project,** at the `fps` of the composition it goes into:
   ```sh
   node title.ts title.json path/to/project --as intro-title --fps 30 --at 1 --set title="RAW" --set accent="#F2A85C"
   ```
6. **Use the lines it prints.** The `<Sequence>` goes last in the composition, or where the title belongs. What comes later is in front:
   ```tsx
   import { IntroTitle } from "./IntroTitle";

   <Sequence name="IntroTitle" from={1 * fps} durationInFrames={6.6 * fps} premountFor={1 * fps}>
     <IntroTitle />
   </Sequence>
   ```
7. `npx remotion still MyComp frame.png --frame=75` for a few frames, and look at them.

## What you get

- `src/IntroTitle.tsx`, a component that shows one picture a frame, and those pictures in `public/intro-title/`. Equal frames share one picture. `--src` names another folder for the component.
- With `--fps`, the title is drawn at that rate, so a 25 fps template moves smoothly in a 30 fps video. In a composition with another rate it still keeps its own time.
- Move the title with `from`, end it early with `durationInFrames`. Past its end it holds its last picture. In Studio the `<Sequence>` can be dragged and trimmed.
- The words and colours are drawn, not React. To change them, run the command again with the same `--as`: the pictures are replaced and your code stays. Give every `--set` again, since each run starts from `title.json`. Words that come from props cannot change them: draw one title for each set of words.
- Nothing plays but the pictures: a sound in the template is left out. Add it with `<Audio>`.

Do not rebuild the title in React to make it editable. Most templates move letter by letter and cut layers with each other, and a rebuilt one is no longer the designer's.

Do not turn the pictures into an animated PNG or WebP for `<AnimatedImage>` either: Chrome counts its frames in whole milliseconds, so at 30 fps the title runs ahead of the video by a frame every 3 seconds.

## Something between the words

This is what makes the title part of the film. Draw it in two halves and put your own element between them:

```sh
node title.ts title.json path/to/project --as title-back --only big-word
node title.ts title.json path/to/project --as title-front --drop big-word
```

Put the biggest word behind and keep the ones that must be read in front. A word that loses a whole letter is no longer that word: move the element or make it smaller.

## What to check

- A frame while the title enters, one while it is read and one while it leaves.
- Words are readable over the brightest and the darkest part of the video.
- The title has the video's size, or the same shape. Another shape is shown whole, in the middle; a small title in a 4K video is soft.
- New projects save each frame as JPEG on the way to the video. For clean edges on coloured letters, render with `--image-format=png`.

## Rights

A template's licence covers what may be made with it. The film is usually allowed, passing on the project file is usually not: never put it in `public`, whose files go along when the project is deployed. The drawn pictures are in there too, so read the licence before you share the project itself or show it in a `<Player>` on a website. Name the template and its source in the handover.
