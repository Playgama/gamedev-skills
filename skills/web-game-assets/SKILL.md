---
name: web-game-assets
description: Choose, download and ship a web game's assets - free CC0 models, textures, sprites and sound packs picked and downloaded before the build starts, one shared palette texture for a pack so it draws cheaply, compressed audio, and a one-command asset pipeline that compresses glTF models several times over without changing how they look or losing the node names the game finds parts by. Use it whenever a web game (three.js, Babylon, PlayCanvas, Phaser, plain WebGL) needs art, models, sound or music, when the developer asks where to get free assets, when a build or download is too big or loads slowly, when models or sounds are added or changed, or before generating sound in code. Measuring frame rate and draw calls is web-game-performance.
license: Apache-2.0
---

# Assets for a web game

Assets are decided before code, and the art choice is the performance choice. A game built from one consistent CC0
pack painted from one palette texture looks coherent, loads fast and draws cheaply. A game assembled from whatever
turned up along the way does none of these.

## 1. Pick and download before the build starts

Settle the look with the developer, then download everything into the project before writing gameplay. Don't search
for assets in the middle of the build: it costs time, mixes styles and licences, and ends in placeholders.

Take assets from libraries that state their licence. CC0 needs no credit and allows commercial use:

| Library | What | Licence |
|---|---|---|
| [Kenney](https://kenney.nl/assets) | 3D kits, 2D sprites, UI, fonts, sound packs | CC0 |
| [Quaternius](https://quaternius.com) | Low-poly 3D, rigged and animated characters | CC0 |
| [KayKit](https://kaylousberg.com) | Low-poly 3D kits on one shared texture | CC0 (free packs) |
| [Poly Haven](https://polyhaven.com) | Models, PBR textures, HDRIs | CC0 |
| [ambientCG](https://ambientcg.com) | PBR textures and materials | CC0 |
| [Poly Pizza](https://poly.pizza) | Low-poly models from many authors | CC0 or CC-BY, per model |
| [OpenGameArt](https://opengameart.org) | Sprites, models, music, sound | Mixed: filter by CC0 |
| [Freesound](https://freesound.org) | Single sounds | Mixed: filter by CC0 |

- Read the licence on the asset's own page; a library's front page is not enough when its licences are mixed. CC-BY
  is fine with a credit; anything "non-commercial" or unclear is out.
- Write each pack down as you download it, in `assets-src/CREDITS.md`: name, URL, author, licence. A CC-BY credit
  then goes into the game's credits screen or description.
- Never take another game's ripped models, sprites or sounds, or anything that copies a known character, even when the
  game is "like" it.
- Keep the downloads as they came in `assets-src/` (below). The archive's own licence file goes with it.

## 2. Sound from packs, not from code

Don't synthesize sound procedurally (Web Audio oscillators, generated noise). Ready-made free sound packs are faster
to wire up and sound far better: Kenney's interface, impact and RPG packs, Freesound filtered by CC0, OpenGameArt's CC0
sound. Pick one pack per kind of sound so they belong together.

**Ship sound compressed.** WAV is for the source folder. The pipeline turns WAV, AIFF and FLAC into mp3 by default,
which plays in every browser; `--audio both` adds ogg, for code that picks a format per browser (older Safari doesn't
play ogg). Playgama's 300 MB limit is not the constraint here: load time is. Load the sounds the first screen needs
first, and the music after the game has started.

## 3. One palette texture per pack

Prefer packs painted from one shared palette texture: every model in the pack uses the same small colour-map image
and the same material. Many CC0 kits ship this way (KayKit's, and many of Kenney's and Quaternius's: look for one small
colormap or palette image used by every model).
- One material is what lets the engine batch, merge or instance many models into a few draw calls. A model carrying
  its own 2K texture costs a draw call of its own on every frame, plus its memory.
- Mixing packs with different materials multiplies draw calls; mixing art styles shows. One pack per game, or packs
  from one author on one palette, is the cheapest way to look consistent.
- The pipeline prints each model's materials and textures, and warns about several materials or textures over 2048 px.
  Merging and instancing in the engine is `web-game-performance`.

## 4. The pipeline: one command

Don't optimize assets by hand. One command turns the source folder into the folder the game ships, and runs again
after every change.

```
assets-src/          the originals, as downloaded or exported: never shipped, outside the build's public folder
  CREDITS.md
  models/ sfx/ music/ ui/
public/assets/       made by the pipeline: what the game loads (or the engine's static folder)
```

1. In the game's project: `npm i -D @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer`
   (and `sharp` for `--textures webp`). Sound needs ffmpeg on the PATH.
2. Copy `scripts/assets.mjs` from this skill into the project's `scripts/`, and add to `package.json`:
   `"assets": "node scripts/assets.mjs assets-src public/assets"`. The pipeline is then part of the project, and
   anyone can run `npm run assets` without the agent.
3. Run it, and read what it prints: each model's size before and after and what it costs to draw, and the warnings.

What it does:
- **Models** (`.glb`, `.gltf`): removes duplicates and unused data, welds vertices, and compresses geometry with
  meshopt: the geometry gets several times smaller with no visible change (a file that is mostly texture shrinks less;
  see "Textures"). Node, mesh, material and animation names are kept, and the run fails if one would disappear.
- **Sound** (`.wav`, `.aif`, `.aiff`, `.flac`): to mp3 (`--audio ogg` or `both`). Compressed sound is copied.
- **Everything else** is copied as it is. Art-tool sources (`.blend`, `.psd`, `.kra`, `.aseprite`…) never ship.
- Unchanged files are skipped, and a file deleted from the source leaves the output too. The output folder belongs to
  the pipeline: it refuses a folder with files it didn't make.

### The loader needs the decoder

Compressed models use `EXT_meshopt_compression` (and `KHR_mesh_quantization` by default). The game's loader must
decode them, from a local copy of the decoder: Playgama refuses games that load code from outside.
- **three.js:**
  ```js
  import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
  import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  ```
- **Babylon.js, PlayCanvas and others:** check that the engine's glTF loader supports `EXT_meshopt_compression`, and
  point its decoder setting at a file in the build rather than a CDN. If it doesn't, run with `--geometry none`.
- Unity, Godot and Cocos import models in the editor and build their own formats: this pipeline is for engines that
  load glTF at runtime.

### Names and positions

- **Never strip node names to save bytes.** Games find parts of a model by name (`getObjectByName('Door')`, a weapon
  socket, a spawn point): a missing name fails silently at runtime. The pipeline doesn't flatten, join or rename nodes,
  and it keeps empty named nodes.
- **Quantized geometry moves a scale and an offset onto the mesh's node.** The model looks the same, but the node's
  own position and scale change (a door at `[1, 2, 3]` reads `[6, 4.5, 3]` with scale 5). The pipeline names every
  node this happened to. If the game's code sets those nodes' position or scale directly, move a parent instead, or
  run with `--geometry float`: a little bigger, and no transform changes.
- After the first run, tell the developer what to check: every model looks as before, and everything the code finds by
  name still works. Run the game or take screenshots to check it yourself only when they ask for that check.

### Textures

`--textures webp` re-encodes embedded textures as WebP and caps them at `--max-texture` (2048 px by default; 1024 is
plenty for most mobile games). It is lossy: say so, and compare screenshots before and after only when the developer
asks to check how it looks. Keep `keep` for pixel art and UI that must stay crisp.

## Rules

- Assets downloaded and credited before the build, never fetched mid-build, never from another game.
- Sound from packs, compressed, never synthesized in code.
- One pack on one palette texture beats a mix of models with their own textures.
- The pipeline is one command in the project; the originals stay in `assets-src/` and never ship.
- Node names are never stripped. A node the pipeline says was moved by quantization is never positioned by code.
