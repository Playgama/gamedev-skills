# Changelog

## 1.2.1: 2026-12-15

Playgama renamed the sandbox to qualification on 2 December 2026, and its MCP tools with it: `publish_sandbox`,
`get_sandbox_state` and `get_sandbox_share` are now `publish_for_qualification`, `get_qualification_state` and
`get_qualification_share`.

- `playgama-game-video` and `playgama-metrics-snapshot` name the new tools, and the loop in the READMEs ends in
  qualification.

`playgama-game-video`, after the checks in Anthropic's plugin portal:

- The template's placeholder fonts are no longer in the repository. `new-video.mjs` downloads them from jsDelivr with
  GSAP, each at an exact version and checked by hash.
- `new-video.mjs` no longer installs puppeteer and `doctor.mjs --hyperframes` is gone. Both print the command instead,
  so nothing is downloaded and run without the developer seeing it. Every printed command pins its version.
- The Windows draft voice is a readable script, `draft-voice.ps1`, instead of a command built in code. It needs
  PowerShell to allow local scripts (execution policy RemoteSigned).
- The README shows its logo with Markdown image syntax, and the templates name no bundled picture.
- TRADEMARKS.md and NOTICE describe the logo files, the sting and the fonts in words instead of file paths.

## 1.2.0: 2026-10-15

Two skills that make a loop from a game's Playgama telemetry to its next build:

- `playgama-metrics-snapshot`: reads the telemetry through the Playgama MCP, every number with its unit, period and
  source. It asks before writing files; saved, the answers go into `analytics-data/` byte for byte, and
  `scripts/snapshot.mjs` records each one's tool, arguments, period, freshness and SHA-256, flags an
  answer processed before its period ended and pages left unfetched, refuses tokens in arguments and answers about
  another game, and keeps the folder out of git.
- `game-engagement-ideas`: finds where players drop off and writes ranked, testable ideas into `docs/ideas.md`, each
  with its observation, cause, change and validation.

Two skills for building the game:

- `web-game-assets`: CC0 assets picked and downloaded before the build, sound from packs, one palette texture per
  pack, and `scripts/assets.mjs`, a one-command pipeline. It compresses glTF models with meshopt, keeps every node,
  mesh, material and animation name (and fails rather than lose one), names the nodes quantization moved, turns WAV into
  mp3, leaves art-tool files out, and skips what hasn't changed.
- `web-game-performance`: numbers before changes. `scripts/perf.mjs` measures frame time, JS time per frame, draw
  calls and triangles in headless Chrome after a warm-up, and compares runs; `scripts/probe.js` shows the same numbers
  on a real phone. Fix JS first, then draw calls, then the GPU; cap touch devices at 60 fps; no adaptive quality in
  the warm-up.
- Running the game, measuring it, taking screenshots and playing it through are on request: the skills do them when
  the developer asks to check performance or how the game looks, and otherwise say what stays unchecked.

The smoke test checks `snapshot.mjs`, measures a WebGL page with known draw calls and JS time, and runs the asset
pipeline; CI runs WebGL on SwiftShader.

## 1.1.1: 2026-10-13

- The sting's preview is an animated WebP picture (122 KB) instead of an MP4, and the README shows it. Plugin
  directories accept text, pictures and fonts in a plugin.
- The skill names its bundled pictures in plain text, not in code formatting, as the directories ask.

## 1.1.0: 2026-10-07

Tested end to end: the published repository, downloaded fresh, made a 32-second trailer of SKY SHIFT in the game's
own look. What the test changed:

- `voice.mjs`, the voice-over in one command per step: takes from ElevenLabs (recommended), OpenAI, Google Gemini or
  Cartesia, or a free draft voice; keys set once in `~/.config/playgama-game-video/.env` and never printed; a page
  to pick takes by ear; the voice track laid out at its times with the music ducked under it.
- `film.mjs` says why a game never got ready: the error the `--ready` expression last threw.
- Filming: scout a whole run at low resolution first, then film one long take and play the shots from it.
- Music: start the track so its lift lands as the game appears after the sting.

Works on macOS, Linux and Windows:

- `doctor.mjs` checks the machine (Node, ffmpeg, puppeteer, Chrome and WebGL, the draft voice, the voice keys) and says
  what to install on that system.
- `new-video.mjs` makes the video's folder (the template, `gsap.min.js`, puppeteer) without shell commands.
- `film.mjs` finds puppeteer in the folder it runs from, checks ffmpeg first, and takes Chrome flags (`--chrome-args`,
  `CHROME_ARGS`) for Linux servers. The draft voice uses Windows' own voices, or espeak-ng on Linux.
- Install steps for each system, in Bash and PowerShell, and a smoke test (`tests/smoke.mjs`) that CI runs on Ubuntu and
  Windows. Tested here on macOS and in Debian 12 on ARM.

Fixed after a fresh-eyes review:

- Node 22+ everywhere: HyperFrames 0.8.38 won't start on older Node.
- Footage stays on the machine: every `snapshot` runs with `--describe false`, and voice keys stay out of the video's
  folder (HyperFrames reads a `.env` there).
- `data-media-start` plays a shot straight from a long take, so there is nothing to cut.
- Keyboard input goes to the document, and the `--each` example keeps its state on `window`.
- The sting's shine tilts as on the reviewed page, in the template and the preview too. The sting can start after a
  cold open (`S` in the template).
- One size, 1920x1080, with `--resolution 4k` for a 4K master. The first-frame rule now says which videos open on
  gameplay.

## 1.0.0: 2026-10-07

The first release.

- `playgama-game-video`: makes a video about a web game in the game's own look, opening on the Playgama AI sting. It
  films real gameplay frame by frame, takes the game's colours and fonts, writes the script from what really
  happened, and renders with HyperFrames.
- Installs as a Claude Code plugin (`/plugin install gamedev-skills@playgama`) or by copying the skill's folder into
  any agent that reads Agent Skills.
