# nakkash bridges

Skills that let your agent use a designer's project in the video tool it already works with. [nakkash](https://github.com/lefinehq/nakkash) opens After Effects, Premiere, Final Cut, Motion and DaVinci Resolve projects with none of them installed; each skill here takes the result into another tool.

| Skill | What it does |
|---|---|
| [`nakkash-bloodshot`](nakkash-bloodshot/SKILL.md) | Designed titles over a [Bloodshot](https://github.com/anomalyco/bloodshot) 3D shot, in front of the subject or behind it |
| [`nakkash-hyperframes`](nakkash-hyperframes/SKILL.md) | Designed titles as a composition of a [HyperFrames](https://github.com/heygen-com/hyperframes) film |
| [`nakkash-remotion`](nakkash-remotion/SKILL.md) | Designed titles as a component of a [Remotion](https://github.com/remotion-dev/remotion) video |

```sh
npx skills add lefinehq/nakkash-bridges
```

The engine, its importers and its own skills are in [lefinehq/nakkash](https://github.com/lefinehq/nakkash). These bridges are separate because the tools they lead to change at their own pace. The nakkash project makes them; the tools' makers do not.

Licensed under Apache-2.0 or MIT, at your choice.
