# web-game-assets

An agent skill for a web game's assets: where to get free CC0 models, textures and sound, how to choose them so the
game looks consistent and draws cheaply, and a one-command pipeline that ships them compressed.

Ask your agent "find assets for a low-poly racing game", "the build is too big" or "add these models to the game".

## What the agent does

1. Settles the look with you, then picks one CC0 pack (or packs on one shared palette texture) and downloads it before
   the build starts, with every licence written down in `assets-src/CREDITS.md`.
2. Takes sound from ready-made packs instead of generating it in code.
3. Sets up the pipeline in your project: `npm run assets` turns `assets-src/` into the folder the game ships.
   - Models: duplicates and unused data removed, geometry compressed with meshopt, every node, mesh, material and
     animation name kept. It fails rather than lose one.
   - Sound: WAV, AIFF and FLAC to mp3 (or ogg).
   - Art-tool files (`.blend`, `.psd`…) never ship; unchanged files are skipped.
4. Sets the game's loader up for the compressed models, and tells you which nodes changed their own transform.

## What you need

- Node 18 or newer, on macOS, Linux or Windows; ffmpeg for sound.
- In the game's project: `npm i -D @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer`
  (and `sharp` to re-encode textures as WebP).

## Install

This skill lives in [Playgama/gamedev-skills](https://github.com/Playgama/gamedev-skills), in its own folder under
`skills/`.

- **Claude Code, as a plugin** (all the skills at once):
  ```
  /plugin marketplace add Playgama/gamedev-skills
  /plugin install gamedev-skills@playgama
  ```
- **Any agent that reads skills:** copy the folder into its skills folder and keep the folder's name. The
  [repository's README](https://github.com/Playgama/gamedev-skills#install) has the folder for each agent and the
  commands for macOS, Linux and Windows.

`web-game-assets` and `web-game-performance` go well together: the art choice is the performance choice.

## What's inside

| Path | What it is |
|---|---|
| `SKILL.md` | The instructions the agent follows |
| `scripts/assets.mjs` | The pipeline: models compressed with their names kept, sound compressed, the rest copied |

## Third-party components

None is bundled: you install them in the game's project.

| Component | Licence |
|---|---|
| [glTF Transform](https://gltf-transform.dev) | MIT |
| [meshoptimizer](https://github.com/zeux/meshoptimizer) | MIT |
| [sharp](https://sharp.pixelplumbing.com) (optional) | Apache-2.0 |
| [FFmpeg](https://ffmpeg.org) | LGPL or GPL, depending on the build |

## Licence

The code and texts are licensed under the
[Apache License 2.0](https://github.com/Playgama/gamedev-skills/blob/main/LICENSE).
