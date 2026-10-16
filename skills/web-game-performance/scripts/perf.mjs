#!/usr/bin/env node
// Measure a web game's frames in headless Chrome, after its warm-up: frame time, JS time per frame, draw calls and
// triangles, long tasks, and what they point at. Numbers, not adjectives: run it before a change and after it, on the
// same machine with the same flags.
//
//   node perf.mjs --url http://localhost:5173 [--seconds 20] [--warmup 10]
//        [--phone]                  a phone-sized touch screen (390x844 at DPR 3) with a 4x slower CPU
//        [--size 1280x720] [--dpr 1] [--cpu 4]      or set them yourself (--cpu: how many times slower)
//        [--ready "window.game && window.game.ready"]   JS that is true once the game is playable
//        [--setup take-setup.js]    JS run once when ready: start a level, skip the menu, spawn the busy scene
//        [--budget 100]             draw calls a frame worth flagging (default 100 with --phone, 300 otherwise)
//        [--json out.json] [--compare before.json]   save the numbers; print them next to an earlier run
//        [--chrome-args "--no-sandbox"]   extra Chrome flags (or CHROME_ARGS): "--enable-unsafe-swiftshader" without a GPU
//
// Headless Chrome on this machine is not a player's phone: compare runs with each other, and take real devices'
// numbers from the probe's overlay on a phone (scripts/probe.js, ?perf) or from the game's performance telemetry.
// Needs Node 18+ and puppeteer (in the folder it runs from, or next to this script), or puppeteer-core with CHROME.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const has = (n) => process.argv.includes('--' + n);
const url = arg('url');
if (!url) { console.error('usage: node perf.mjs --url <game url> [--phone] [--seconds 20] [--warmup 10] [--json out.json]'); process.exit(2); }
const phone = has('phone');
const [W, H] = arg('size', phone ? '390x844' : '1280x720').split('x').map(Number);
const DPR = +arg('dpr', phone ? 3 : 1), CPU = +arg('cpu', phone ? 4 : 1);
const SEC = +arg('seconds', 20), WARM = +arg('warmup', 10);
const BUDGET = +arg('budget', phone ? 100 : 300);
const readyExpr = arg('ready', '');
const setup = arg('setup') ? readFileSync(path.resolve(arg('setup')), 'utf8') : '';

// puppeteer, or puppeteer-core with CHROME=/path/to/chrome: next to this script, then in the folder it runs from
async function loadPuppeteer() {
  for (const name of ['puppeteer', 'puppeteer-core']) {
    try { return { name, lib: (await import(name)).default }; } catch { /* not next to the script */ }
    try {
      const m = await import(pathToFileURL(createRequire(path.join(process.cwd(), 'index.js')).resolve(name)).href);
      return { name, lib: m.default?.launch ? m.default : m.default?.default || m };
    } catch { /* not in the current folder either */ }
  }
  return null;
}
const pp = await loadPuppeteer();
if (!pp) { console.error('puppeteer is not installed: npm i -D puppeteer (in the game\'s project, or next to this script)'); process.exit(1); }
if (pp.name === 'puppeteer-core' && !process.env.CHROME) { console.error('puppeteer-core needs CHROME=/path/to/chrome'); process.exit(1); }

const chromeArgs = ['--hide-scrollbars', '--mute-audio', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
  ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
  ...`${process.env.CHROME_ARGS || ''} ${arg('chrome-args', '')}`.split(/\s+/).filter(Boolean)];
let browser;
try {
  browser = await pp.lib.launch({ headless: true, args: chromeArgs, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
} catch (e) {
  console.error(`Chrome didn't start: ${String(e.message || e).split('\n')[0]}\n  npx puppeteer browsers install chrome` +
    (process.platform === 'linux' ? '; in a container or under AppArmor, CHROME_ARGS="--no-sandbox"' : ''));
  process.exit(1);
}
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.setViewport({ width: W, height: H, deviceScaleFactor: DPR, isMobile: phone, hasTouch: phone });
if (CPU > 1) await page.emulateCPUThrottling(CPU);
await page.evaluateOnNewDocument(readFileSync(path.join(here, 'probe.js'), 'utf8'));
await page.goto(url, { waitUntil: 'domcontentloaded' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ready = !readyExpr, why = '';
for (let i = 0; i < 240 && !ready; i++) {
  await sleep(250);
  ready = await page.evaluate(`!!(${readyExpr})`).catch((e) => { why = String(e.message || e).split('\n')[0]; return false; });
}
if (!ready) { console.error('the game never got ready (check --ready)' + (why ? `; it last threw: ${why}` : '')); await browser.close(); process.exit(1); }
const gl = await page.evaluate(() => { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); });
if (setup) await page.evaluate(setup);
// the warm-up counts from here: loading is over, the scene the setup made is the one measured
await page.evaluate(() => window.__perf.reset());
process.stdout.write(`warming up ${WARM} s, then measuring ${SEC} s at ${W}x${H}, DPR ${DPR}${CPU > 1 ? `, CPU ${CPU}x slower` : ''}…\n`);
await sleep((WARM + SEC) * 1000);
const s = await page.evaluate((w) => window.__perf.report(w), WARM * 1000);
await browser.close();

const old = arg('compare') ? JSON.parse(readFileSync(arg('compare'), 'utf8')) : null;
const rows = [
  ['fps (avg / p10)', `${s.fps_avg} / ${s.fps_p10}`, old && `${old.fps_avg} / ${old.fps_p10}`],
  ['frame time p50 / p95 / p99 ms', `${s.frame_time_p50_ms} / ${s.frame_time_p95_ms} / ${s.frame_time_p99_ms}`,
    old && `${old.frame_time_p50_ms} / ${old.frame_time_p95_ms} / ${old.frame_time_p99_ms}`],
  ['frames over 50 / 100 ms', `${s.frames_over_50ms} / ${s.frames_over_100ms}`, old && `${old.frames_over_50ms} / ${old.frames_over_100ms}`],
  ['JS per frame p50 / p95 ms', `${s.js_p50_ms} / ${s.js_p95_ms}`, old && `${old.js_p50_ms} / ${old.js_p95_ms}`],
  ['draw calls p50 / max', `${s.draw_calls_p50} / ${s.draw_calls_max}`, old && `${old.draw_calls_p50} / ${old.draw_calls_max}`],
  ['triangles p50 / max', `${s.triangles_p50} / ${s.triangles_max}`, old && `${old.triangles_p50} / ${old.triangles_max}`],
  ['long tasks (max ms)', `${s.long_task_count} (${s.long_task_max_ms ?? '-'})`, old && `${old.long_task_count} (${old.long_task_max_ms ?? '-'})`],
];
console.log(`\n${s.frame_count} frames over ${(s.measured_ms / 1000).toFixed(1)} s after a ${WARM} s warm-up${old ? '        before' : ''}`);
for (const [k, v, o] of rows) console.log(`  ${k.padEnd(32)}${String(v).padEnd(22)}${o ?? ''}`);

// what the numbers point at, in the order to act on them
const notes = [];
if (!s.frame_count) notes.push('No frames measured: the game draws without requestAnimationFrame, or it stopped. Check --ready and --setup.');
else {
  if (!gl) notes.push('This Chrome has no WebGL: draw calls read 0. Without a GPU, CHROME_ARGS="--enable-unsafe-swiftshader".');
  if (s.js_p50_ms > 10) notes.push(`JS-bound: ${s.js_p50_ms} ms of JS in a typical frame. Graphics settings won't help until it is under 10 ms: profile the update loop first.`);
  else if (s.js_p95_ms > 10) notes.push(`JS spikes: typical frames are fine (${s.js_p50_ms} ms) but 1 in 20 takes ${s.js_p95_ms} ms. Look for garbage, work in bursts, loading mid-game.`);
  if (s.draw_calls_p50 > BUDGET) notes.push(`${s.draw_calls_p50} draw calls a frame, over ${BUDGET}: merge static meshes, instance repeated ones, share one material.`);
  const slow = s.frame_time_p50_ms > 1000 / 55;
  if (slow && s.js_p50_ms <= 10 && s.draw_calls_p50 <= BUDGET) notes.push(`Slow frames with little JS and few draw calls: the GPU. Try a lower pixel ratio (now ${s.device_pixel_ratio}), cheaper shaders and post effects, fewer transparent layers.`);
  if (s.frames_over_100ms) notes.push(`${s.frames_over_100ms} frames over 100 ms after the warm-up: hitches a player feels. Look for shaders compiled or assets loaded during play.`);
  if (!notes.length || (notes.length === 1 && !gl)) notes.push('Nothing stands out here. Check a real phone with the probe\'s overlay (?perf) before calling it done.');
}
console.log('\n' + notes.map((n) => '- ' + n).join('\n'));
if (errors.length) console.log('\n' + [...new Set(errors)].slice(0, 5).join('\n'));
if (arg('json')) { writeFileSync(arg('json'), JSON.stringify({ url, size: `${W}x${H}`, dpr: DPR, cpu: CPU, ...s }, null, 2) + '\n'); console.log(`\n${arg('json')}`); }
