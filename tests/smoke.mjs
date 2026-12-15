#!/usr/bin/env node
// A smoke test of the skill's scripts on this machine, the one CI runs on Linux and Windows. It serves a tiny canvas
// game, films a second of it and a still, samples the still's colours, makes and lays out a draft voice, makes a
// video folder, makes and verifies a telemetry snapshot, measures a WebGL page and runs the asset pipeline.
//
//   npm i --no-save puppeteer      (or puppeteer-core with CHROME=/path/to/chrome)
//   node tests/smoke.mjs           (CHROME_ARGS="--no-sandbox" in a container or on Ubuntu 24.04)
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const scripts = path.join(root, 'skills', 'playgama-game-video', 'scripts');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'pgv-smoke-'));
const run = promisify(execFile);
// the children run asynchronously, so this process keeps serving the game while Chrome films it
const node = (script, args) => run(process.execPath, [path.join(scripts, script), ...args], { cwd: root, maxBuffer: 1 << 24 })
  .then((r) => r.stdout);
const probe = (f, args) => run('ffprobe', ['-v', 'error', ...args, '-of', 'csv=p=0', f]).then((r) => r.stdout.trim());

const page = readFileSync(path.join(root, 'tests', 'game', 'index.html'));
const webgl = readFileSync(path.join(root, 'tests', 'game', 'webgl.html'));
const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(req.url.startsWith('/webgl.html') ? webgl : page);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const ready = ['--ready', 'window.game && window.game.ready'];

let failed = 0;
const step = async (name, fn) => {
  try {
    const said = await fn();
    console.log(`ok    ${name}${said ? `: ${said}` : ''}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${String(e.stderr || e.message || e).trim().split('\n').slice(0, 4).join(' | ')}`);
  }
};

console.log(`smoke test on ${process.platform}, node ${process.versions.node}, in ${tmp}`);
await step('doctor', async () => (await node('doctor.mjs', []).catch((e) => e.stdout || '')).trim().split('\n').pop());
await step('film a clip', async () => {
  const out = path.join(tmp, 'clip.mp4');
  await node('film.mjs', ['--url', url, '--out', out, '--seconds', '1', '--size', '640x360', ...ready]);
  const n = parseInt(await probe(out, ['-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames']), 10);
  if (n !== 30) throw new Error(`${n} frames, not 30`);
  return `${n} frames`;
});
await step('film a still', async () => {
  await node('film.mjs', ['--url', url, '--out', path.join(tmp, 'still'), '--still', '0.5', '--size', '640x360', ...ready]);
  if (!existsSync(path.join(tmp, 'still-0.5s.png'))) throw new Error('no still-0.5s.png');
  return 'still-0.5s.png';
});
await step('palette', async () => {
  const out = await node('palette.mjs', [path.join(tmp, 'still-0.5s.png'), '--colors', '4']);
  if (!/#[0-9a-f]{6}/.test(out)) throw new Error(out);
  return out.trim().split('\n').slice(1).map((l) => l.slice(0, 7)).join(' ');
});
await step('draft voice', async () => {
  const lines = path.join(tmp, 'vo', 'lines.json');
  mkdirSync(path.dirname(lines), { recursive: true });
  writeFileSync(lines, JSON.stringify({ provider: 'draft', spoken: { Playgama: 'play-GAH-ma' }, lines: [
    { id: 'v1', at: 0.5, text: 'Every gate swaps the car.' }, { id: 'v2', at: 2.5, text: 'Play free on Playgama.' }] }));
  await node('voice.mjs', ['make', lines]);
  await node('voice.mjs', ['review', lines]);
  await node('voice.mjs', ['lay', lines, '--length', '5', '--out', path.join(tmp, 'audio')]);
  const d = +(await probe(path.join(tmp, 'audio', 'voice.wav'), ['-show_entries', 'format=duration']));
  if (Math.abs(d - 5) > 0.05) throw new Error(`voice.wav is ${d} s, not 5`);
  return `voice.wav ${d.toFixed(2)} s`;
});
await step('new video folder', async () => {
  const v = path.join(tmp, 'video');
  await node('new-video.mjs', [v]);
  for (const f of ['index.html', 'gsap.min.js', '.gitignore', 'package.json', 'clips', 'audio', 'fonts/OFL.txt',
    'fonts/dm-mono-400-latin.woff2', 'fonts/dm-mono-500-latin.woff2']) {
    if (!existsSync(path.join(v, f))) throw new Error(`no ${f}`);
  }
  return 'index.html, gsap.min.js, fonts, folders';
});
await step('telemetry snapshot', async () => {
  const snap = path.join(root, 'skills', 'playgama-metrics-snapshot', 'scripts');
  const sn = (args) => run(process.execPath, [path.join(snap, 'snapshot.mjs'), ...args], { cwd: tmp }).then((r) => r.stdout.trim());
  const app = 'smoke-app';
  const dir = path.join(tmp, (await sn(['init', '--app', app, '--from', '2026-10-01', '--to', '2026-10-14', '--root', 'analytics-data']))
    .split('\n')[0]);
  // the shape get_game_telemetry_analytics answers: processed before its period ended, with a page left
  const answer = path.join(tmp, 'answer.json');
  writeFileSync(answer, JSON.stringify({ schema_version: '2', application_id: app,
    period: { from: '2026-10-01T00:00:00Z', to_exclusive: '2026-10-15T00:00:00Z' },
    overview: { event_count: 60, processed_at: '2026-10-10T02:00:30Z' }, events_page: { next_cursor: 'abc', limit: 5 } }, null, 2));
  const args = JSON.stringify({ applicationId: app, dateFrom: '2026-10-01', dateTo: '2026-10-14' });
  const said = await sn(['add', dir, answer, '--tool', 'get_game_telemetry_analytics', '--args', args]);
  if (!/before the period ends/.test(said) || !/events_page\.next_cursor/.test(said)) throw new Error(`add said: ${said}`);
  if (await sn(['add', dir, answer, '--tool', 'x', '--args', '{"token":"t"}']).then(() => true, () => false)) {
    throw new Error('a token in --args was accepted');
  }
  // a README still to fill in fails; filled in, it passes
  if (await sn(['verify', dir]).then(() => true, () => false)) throw new Error('verify passed with TODO in README.md');
  const readme = path.join(dir, 'README.md');
  writeFileSync(readme, readFileSync(readme, 'utf8').replace(/\bTODO\b/g, 'filled'));
  await sn(['verify', dir]);
  writeFileSync(path.join(dir, '01-get_game_telemetry_analytics.json'), '{}');
  if (await sn(['verify', dir]).then(() => true, () => false)) throw new Error('verify passed a changed answer');
  return 'init, add, verify';
});
await step('performance probe', async () => {
  // a WebGL page with known numbers: 25 draw calls of one triangle each and 12 ms of JS a frame
  const out = await run(process.execPath, [path.join(root, 'skills', 'web-game-performance', 'scripts', 'perf.mjs'),
    '--url', `${url}webgl.html?calls=25&js=12`, ...ready, '--warmup', '1', '--seconds', '2', '--json', path.join(tmp, 'perf.json')],
  { cwd: root }).then((r) => r.stdout);
  const s = JSON.parse(readFileSync(path.join(tmp, 'perf.json'), 'utf8'));
  if (!s.frame_count) throw new Error(`no frames measured: ${out.trim().split('\n').pop()}`);
  if (s.draw_calls_p50 !== 25 || s.triangles_p50 !== 25) throw new Error(`${s.draw_calls_p50} draw calls and ${s.triangles_p50} triangles, not 25 (no WebGL?)`);
  if (!(s.js_p50_ms >= 11) || !/JS-bound/.test(out)) throw new Error(`JS ${s.js_p50_ms} ms a frame, and no JS-bound note`);
  return `${s.frame_count} frames, ${s.draw_calls_p50} draw calls, JS ${s.js_p50_ms} ms`;
});
await step('asset pipeline', async () => {
  const { Document, NodeIO } = await import('@gltf-transform/core');
  const src = path.join(tmp, 'assets-src'), out = path.join(tmp, 'assets-out');
  mkdirSync(path.join(src, 'models'), { recursive: true }); mkdirSync(path.join(src, 'sfx'), { recursive: true });
  // a model a game would look into by name: a door with a mesh, an empty socket, two materials
  const doc = new Document(), buf = doc.createBuffer();
  const pos = doc.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 10, 0, 0, 0, 5, 0, 10, 5, 0])).setBuffer(buf);
  const idx = doc.createAccessor().setType('SCALAR').setArray(new Uint16Array([0, 1, 2, 2, 1, 3])).setBuffer(buf);
  const part = (name, mat) => doc.createMesh(name).addPrimitive(doc.createPrimitive().setAttribute('POSITION', pos).setIndices(idx)
    .setMaterial(doc.createMaterial(mat)));
  doc.createScene('S').addChild(doc.createNode('Root').addChild(doc.createNode('Door').setMesh(part('Box', 'Wood')).setTranslation([1, 2, 3]))
    .addChild(doc.createNode('Lid').setMesh(part('Box2', 'Metal'))).addChild(doc.createNode('WeaponSocket')));
  await new NodeIO().write(path.join(src, 'models', 'chest.glb'), doc);
  await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', path.join(src, 'sfx', 'beep.wav')]);
  writeFileSync(path.join(src, 'art.psd'), 'x');

  const said = await run(process.execPath, [path.join(root, 'skills', 'web-game-assets', 'scripts', 'assets.mjs'), src, out], { cwd: root })
    .then((r) => r.stdout);
  for (const f of ['models/chest.glb', 'sfx/beep.mp3']) if (!existsSync(path.join(out, f))) throw new Error(`no ${f}`);
  if (existsSync(path.join(out, 'art.psd'))) throw new Error('art.psd shipped');
  const back = (await new NodeIO().registerExtensions((await import('@gltf-transform/extensions')).ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': (await import('meshoptimizer')).MeshoptDecoder }).read(path.join(out, 'models', 'chest.glb'))).getRoot();
  const names = [...back.listNodes(), ...back.listMaterials()].map((x) => x.getName());
  for (const n of ['Door', 'Lid', 'WeaponSocket', 'Wood', 'Metal']) if (!names.includes(n)) throw new Error(`"${n}" lost`);
  if (!/moved the scale and offset of Door/.test(said)) throw new Error('no warning about the quantized Door');
  return 'chest.glb names kept, beep.mp3, art.psd left out';
});
server.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
