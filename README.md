# Playgama gamedev skills

Agent skills for game developers, from [Playgama](https://playgama.com). Each one is a folder in the open
[Agent Skills](https://agentskills.io) format, so it works in Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot
and other agents that read skills, on macOS, Linux and Windows.

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Format: Agent Skills](https://img.shields.io/badge/format-Agent%20Skills-9747ff.svg)](https://agentskills.io)

## Made this way

[![How to Make a Game with AI: from a 3D Model to Playgama](https://img.youtube.com/vi/KGID1fQxtxM/maxresdefault.jpg)](https://www.youtube.com/watch?v=KGID1fQxtxM)

[How to Make a Game with AI: from a 3D Model to Playgama](https://www.youtube.com/watch?v=KGID1fQxtxM), an 11-minute
tutorial on Playgama's YouTube channel. It was made the way `playgama-game-video` works: real gameplay filmed frame by
frame, the real prompts and the agent's steps on screen, a voice-over, rendered with HyperFrames.

## Skills

| Skill | What it does |
|---|---|
| [playgama-game-video](skills/playgama-game-video/) | Makes a video about your web game (a trailer, a Short, a devlog or a "how I made it" story) in the game's own look, opening on the Playgama AI sting |
| [playgama-metrics-snapshot](skills/playgama-metrics-snapshot/) | Reads your game's Playgama telemetry, every number with its unit, period and source; if you say so, saves it as a snapshot you can check |
| [game-engagement-ideas](skills/game-engagement-ideas/) | Reads the numbers next to the code, finds where players drop off, and writes ranked, testable ideas into `docs/ideas.md` |
| [web-game-assets](skills/web-game-assets/) | Picks free CC0 models, textures and sound before the build, one palette texture per pack, and ships them through a one-command pipeline that compresses models without losing their node names |
| [web-game-performance](skills/web-game-performance/) | Measures frame time, JS time and draw calls after the warm-up, fixes JS first, then draw calls, then the GPU, and caps phones at 60 fps |

`playgama-metrics-snapshot` and `game-engagement-ideas` make a loop with your next build, and the next look at the
numbers measures the new build:

```
playgama-metrics-snapshot  ->  game-engagement-ideas  ->  you build the top idea  ->  playgama-publish
 the numbers, with sources      where players drop,         into a new version,         the new build in the
 (analytics-data/, if saved)    ranked ideas (ideas.md)     one idea per build          sandbox (Playgama plugin)
        ^---------------------- the next look at the numbers measures the new build ----------------'
```

`playgama-publish` and the Playgama MCP the loop reads from come with Playgama's Developer Console plugin.

## Who it's for

- **Developers building web games with an AI agent** who want a trailer, a Short or a devlog without opening a video
  editor.
- **Studios publishing on Playgama** that need a video for the game's page, a store or their channel.
- **Entrants in Playgama challenges** who need a video of their entry.
- **Developers with a game live on Playgama** who want to know where players drop off and what to change next.
- **Anyone building a web game** who wants it to load fast and hold 60 fps on a phone.

## Install

### Claude Code: as a plugin

```
/plugin marketplace add Playgama/gamedev-skills
/plugin install gamedev-skills@playgama
```

### Any agent: copy a skill's folder

Clone the repository, then copy the skills' folders into your agent's skills folder. Keep each folder's name: it must
match the skill's.

macOS and Linux:

```bash
git clone https://github.com/Playgama/gamedev-skills.git

# Codex, Cursor, Gemini CLI, GitHub Copilot (one skill: name its folder instead of *)
mkdir -p ~/.agents/skills && cp -R gamedev-skills/skills/* ~/.agents/skills/

# Claude Code, without the plugin
mkdir -p ~/.claude/skills && cp -R gamedev-skills/skills/* ~/.claude/skills/
```

Windows (PowerShell):

```powershell
git clone https://github.com/Playgama/gamedev-skills.git

# Codex, Cursor, Gemini CLI, GitHub Copilot (one skill: name its folder instead of *)
New-Item -ItemType Directory -Force $HOME\.agents\skills | Out-Null
Copy-Item -Recurse gamedev-skills\skills\* $HOME\.agents\skills\

# Claude Code, without the plugin
New-Item -ItemType Directory -Force $HOME\.claude\skills | Out-Null
Copy-Item -Recurse gamedev-skills\skills\* $HOME\.claude\skills\
```

| Agent | For all your projects | For one project |
|---|---|---|
| Claude Code | `~/.claude/skills/` | `.claude/skills/` |
| Codex | `~/.agents/skills/` | `.agents/skills/` |
| Cursor | `~/.agents/skills/` or `~/.cursor/skills/` | `.agents/skills/` or `.cursor/skills/` |
| Gemini CLI | `~/.agents/skills/` or `~/.gemini/skills/` | `.agents/skills/` or `.gemini/skills/` |
| GitHub Copilot in VS Code | `~/.agents/skills/` or `~/.copilot/skills/` | `.agents/skills/` or `.github/skills/` |
| Another agent that reads skills | its skills folder (see its docs) | |

Each skill's own README says what it needs, on each system.

## Quick start

Open your game's project in your agent and ask, for example:

- "Make a 30-second trailer of my game running at localhost:5173."
- "Make a vertical Short about how I built this game with an AI agent."
- "Make a 'how I made it' video from this project's history."
- "How is my game doing on Playgama? Pull last week's analytics."
- "Why do players leave after the first level? Write ideas into docs/ideas.md."
- "Find free low-poly assets for a racing game and set up the asset pipeline."
- "The game lags on my phone: measure it and fix the worst of it."

For a video, the agent agrees on it with you, collects the story, and shows you the script and the game's look before
it records any voice. For analytics, it saves every answer it reads and doesn't change the game.

## Licence

The code and texts are licensed under the [Apache License 2.0](LICENSE). The Playgama and Playgama AI names and logos
belong to Playgama and are not covered by that licence: [`TRADEMARKS.md`](TRADEMARKS.md) says how you may use them.
[`NOTICE`](NOTICE) lists the copyright and the bundled fonts. Changes are in [`CHANGELOG.md`](CHANGELOG.md).
