#!/usr/bin/env node
// The game's asset pipeline in one command: the originals stay in a source folder that never ships, and the output
// folder gets models compressed, sounds compressed, and everything else copied. Run it again after every change in
// the source: unchanged files are skipped, files gone from the source leave the output.
//
//   node assets.mjs <source folder> <output folder>
//        [--geometry quantized | float | none]   models: meshopt with quantized vertices (smallest, the default), meshopt
//                                               on full-precision vertices (no node transforms touched), or only cleanup
//        [--textures keep | webp]  [--max-texture 2048]   webp re-encodes and caps embedded textures (needs sharp)
//        [--audio mp3 | ogg | both]              uncompressed sound (wav, aiff, flac) to mp3 (default), ogg, or both
//        [--force]                               rebuild everything
//
// Models keep every node name and animation name, and the run fails if one would disappear: games find parts of a
// model by name. Each model's line says what it costs to draw: its meshes, materials and textures.
// Needs Node 18+, ffmpeg on the PATH for sound, and in the game's project:
//   npm i -D @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer   (sharp for webp)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const flag = (n) => { const i = argv.indexOf('--' + n); return i >= 0 ? !!argv.splice(i, 1) : false; };
const GEOMETRY = arg('geometry', 'quantized'), TEXTURES = arg('textures', 'keep'), MAXTEX = +arg('max-texture', 2048);
const AUDIO = arg('audio', 'mp3'), FORCE = flag('force');
const [srcArg, outArg] = argv;
if (!srcArg || !outArg) { console.error('usage: node assets.mjs <source folder> <output folder> [--geometry quantized|float|none] [--audio mp3|ogg|both]'); process.exit(2); }
if (!['quantized', 'float', 'none'].includes(GEOMETRY) || !['keep', 'webp'].includes(TEXTURES) || !['mp3', 'ogg', 'both'].includes(AUDIO)) {
  console.error('--geometry is quantized, float or none; --textures keep or webp; --audio mp3, ogg or both'); process.exit(2);
}
const SRC = path.resolve(srcArg), OUT = path.resolve(outArg);
if (!existsSync(SRC)) { console.error(`${SRC} does not exist`); process.exit(1); }
if (OUT === SRC || OUT.startsWith(SRC + path.sep) || SRC.startsWith(OUT + path.sep)) {
  console.error('the output folder must be outside the source folder, and the other way round'); process.exit(2);
}

const MODELS = new Set(['.glb', '.gltf']), RAW_AUDIO = new Set(['.wav', '.aif', '.aiff', '.flac']);
// what the pipeline itself never ships: system files, and source files of art tools
const SKIP = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$|\.(blend\d*|psd|kra|xcf|aseprite|ase|ai|max|ma|mb|spp|sbs|sbsar)$/i;
const CACHE = '.assets-cache.json';
const OPTIONS = JSON.stringify({ GEOMETRY, TEXTURES, MAXTEX, AUDIO, v: 1 });

// the libraries, from the game's project first, then next to this script
const req = createRequire(path.join(process.cwd(), 'index.js'));
async function lib(name) {
  try { return await import(pathToFileURL(req.resolve(name)).href); } catch { /* not in the project */ }
  try { return await import(name); } catch { return null; }
}

const files = [];
const walk = (d) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    const rel = path.relative(SRC, p).split(path.sep).join('/');
    if (SKIP.test(rel)) continue;
    if (e.isDirectory()) walk(p); else if (e.isFile()) files.push(rel);
  }
};
walk(SRC);
// a .gltf's .bin and textures go with it, not on their own
const uris = (file, rel) => {
  try {
    const j = JSON.parse(readFileSync(file, 'utf8'));
    return [...(j.buffers || []), ...(j.images || [])].filter((r) => r.uri && !r.uri.startsWith('data:'))
      .map((r) => path.posix.normalize(path.posix.join(path.posix.dirname(rel), decodeURI(r.uri))));
  } catch { return []; } // a broken .gltf fails when it is read below
};
const gltfDeps = new Map(files.filter((f) => f.toLowerCase().endsWith('.gltf')).map((f) => [f, uris(path.join(SRC, f), f)]));
const isDep = new Set([...gltfDeps.values()].flat());

const needsModels = files.some((f) => MODELS.has(path.extname(f).toLowerCase()));
let io, fn, Encoder, EXTMeshopt, sharp;
if (needsModels) {
  const core = await lib('@gltf-transform/core'), ext = await lib('@gltf-transform/extensions');
  fn = await lib('@gltf-transform/functions');
  const mo = await lib('meshoptimizer');
  if (!core || !ext || !fn || !mo) {
    console.error('models need: npm i -D @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer');
    process.exit(1);
  }
  Encoder = mo.MeshoptEncoder;
  await mo.MeshoptEncoder.ready; await mo.MeshoptDecoder.ready;
  io = new core.NodeIO().setLogger(new core.Logger(core.Logger.Verbosity.WARN)).registerExtensions(ext.ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': mo.MeshoptEncoder, 'meshopt.decoder': mo.MeshoptDecoder });
  EXTMeshopt = ext.EXTMeshoptCompression;
  if (TEXTURES === 'webp') {
    const m = await lib('sharp');
    if (!m) { console.error('--textures webp needs: npm i -D sharp'); process.exit(1); }
    sharp = m.default || m;
  }
}
const needsAudio = files.some((f) => RAW_AUDIO.has(path.extname(f).toLowerCase()));
if (needsAudio) {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch {
    console.error('sound needs ffmpeg on the PATH (macOS: brew install ffmpeg; Linux: sudo apt install ffmpeg; Windows: winget install Gyan.FFmpeg)');
    process.exit(1);
  }
}

mkdirSync(OUT, { recursive: true });
const cachePath = path.join(OUT, CACHE);
const ownOut = existsSync(cachePath);
if (!ownOut && readdirSync(OUT).length) {
  console.error(`${OUT} has files this pipeline didn't make. Point it at an empty or new folder: it deletes what it no longer makes.`);
  process.exit(1);
}
const cache = ownOut ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
const next = {};
const kb = (n) => (n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
let before = 0, after = 0, failed = 0;
const warnings = [];

// names and transforms a game might look up, read from the file as written
const facts = (doc) => {
  const root = doc.getRoot();
  const nodes = root.listNodes();
  const scene = root.getDefaultScene() || root.listScenes()[0];
  let prims = 0;
  scene?.traverse((n) => { if (n.getMesh()) prims += n.getMesh().listPrimitives().length; });
  const sizes = root.listTextures().map((t) => t.getSize()).filter(Boolean);
  return {
    names: new Map(nodes.filter((n) => n.getName()).map((n) => [n.getName(), [...n.getTranslation(), ...n.getRotation(), ...n.getScale()]])),
    animations: root.listAnimations().map((a) => a.getName()).sort(),
    materialNames: root.listMaterials().map((m) => m.getName()).filter(Boolean),
    meshNames: root.listMeshes().map((m) => m.getName()).filter(Boolean),
    prims, materials: root.listMaterials().length, textures: root.listTextures().length,
    biggest: sizes.reduce((m, s) => Math.max(m, s[0], s[1]), 0),
  };
};

async function model(rel, dest) {
  const doc = await io.read(path.join(SRC, rel));
  const was = facts(doc);
  // keepUniqueNames: two identical materials named "Wood" and "Metal" stay two, so code that finds them by name works
  const steps = [fn.dedup({ keepUniqueNames: true }), fn.prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }), fn.weld()];
  if (TEXTURES === 'webp') steps.push(fn.textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [MAXTEX, MAXTEX] }));
  if (GEOMETRY === 'quantized') steps.push(fn.meshopt({ encoder: Encoder, level: 'medium' }));
  if (GEOMETRY === 'float') steps.push(fn.reorder({ encoder: Encoder }));
  await doc.transform(...steps);
  if (GEOMETRY === 'float') {
    doc.createExtension(EXTMeshopt).setRequired(true).setEncoderOptions({ method: EXTMeshopt.EncoderMethod.QUANTIZE });
  }
  mkdirSync(path.dirname(dest), { recursive: true });
  await io.write(dest, doc);
  const now = facts(await io.read(dest));

  const gone = (kind, a, b) => a.filter((n) => !b.includes(n)).map((n) => `${kind} "${n}"`);
  const lost = [...gone('node', [...was.names.keys()], [...now.names.keys()]), ...gone('animation', was.animations, now.animations),
    ...gone('material', was.materialNames, now.materialNames), ...gone('mesh', was.meshNames, now.meshNames)];
  if (lost.length) {
    rmSync(dest, { force: true });
    throw new Error(`would lose ${lost.slice(0, 8).join(', ')}${lost.length > 8 ? ` and ${lost.length - 8} more` : ''}`);
  }
  // float32 noise (a scale of 1.0000001 written as 1) is not a move
  const same = (a, b) => b && a.every((v, i) => Math.abs(v - b[i]) <= 1e-5 * Math.max(1, Math.abs(v)));
  const moved = [...was.names].filter(([n, t]) => !same(t, now.names.get(n))).map(([n]) => n);
  if (moved.length) {
    warnings.push(`${rel}: quantizing moved the scale and offset of ${moved.slice(0, 6).join(', ')}${moved.length > 6 ? ` and ${moved.length - 6} more` : ''} ` +
      'onto their nodes. Code that sets these nodes\' position or scale will misplace them: move a parent instead, or use --geometry float.');
  }
  if (now.materials > 1) warnings.push(`${rel}: ${now.materials} materials. Each is at least one draw call per copy on screen; a pack on one shared palette texture draws in one.`);
  if (now.biggest > 2048) warnings.push(`${rel}: a ${now.biggest}px texture. --textures webp --max-texture 2048 (or 1024) caps it.`);
  return `${now.prims} mesh parts, ${now.materials} materials, ${now.textures} textures`;
}

function sound(rel, dest) {
  const outs = [];
  for (const kind of AUDIO === 'both' ? ['mp3', 'ogg'] : [AUDIO]) {
    const o = dest.replace(/\.[^.]+$/, '.' + kind);
    mkdirSync(path.dirname(o), { recursive: true });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(SRC, rel), '-vn', '-map_metadata', '-1',
      ...(kind === 'mp3' ? ['-c:a', 'libmp3lame', '-q:a', '4'] : ['-c:a', 'libvorbis', '-q:a', '4']), o]);
    outs.push(o);
  }
  return outs;
}

for (const rel of files) {
  if (isDep.has(rel)) continue;
  const ext = path.extname(rel).toLowerCase();
  const src = path.join(SRC, rel), dest = path.join(OUT, rel);
  const buf = readFileSync(src);
  // a .gltf's hash covers its .bin and textures too, so changing one rebuilds it
  const hash = createHash('sha256').update(buf).update(OPTIONS);
  for (const d of gltfDeps.get(rel) || []) if (existsSync(path.join(SRC, d))) hash.update(readFileSync(path.join(SRC, d)));
  const key = hash.digest('hex');
  const old = cache[rel];
  before += buf.length;
  if (!FORCE && old && old.key === key && old.outs.every((o) => existsSync(path.join(OUT, o)))) {
    next[rel] = old; after += old.outs.reduce((s, o) => s + statSync(path.join(OUT, o)).size, 0);
    continue;
  }
  try {
    let outs, note = '';
    if (MODELS.has(ext)) {
      note = await model(rel, dest);
      outs = [rel, ...(ext === '.gltf' ? uris(dest, rel) : [])];
    } else if (RAW_AUDIO.has(ext)) {
      outs = sound(rel, dest).map((o) => path.relative(OUT, o).split(path.sep).join('/'));
    } else {
      mkdirSync(path.dirname(dest), { recursive: true });
      copyFileSync(src, dest);
      outs = [rel];
      if (/\.(mp3|ogg|m4a|opus|webm)$/i.test(ext) && buf.length > 2 * 1024 * 1024) warnings.push(`${rel}: ${kb(buf.length)} of sound. Music at -q:a 4 is about 1 MB a minute; this may be worth re-encoding.`);
    }
    const size = outs.reduce((s, o) => s + statSync(path.join(OUT, o)).size, 0);
    after += size;
    next[rel] = { key, outs };
    if (MODELS.has(ext) || RAW_AUDIO.has(ext)) console.log(`${rel}  ${kb(buf.length)} -> ${kb(size)}${note ? `  (${note})` : ''}`);
  } catch (e) {
    failed++;
    console.error(`FAIL  ${rel}: ${String(e.message || e).split('\n')[0]}`);
  }
}

// what the source no longer has leaves the output
const keep = new Set([CACHE, ...Object.values(next).flatMap((n) => n.outs)]);
let removed = 0;
const sweep = (d) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name), rel = path.relative(OUT, p).split(path.sep).join('/');
    if (e.isDirectory()) { sweep(p); if (!readdirSync(p).length) rmSync(p, { recursive: true }); } else if (!keep.has(rel)) { rmSync(p); removed++; }
  }
};
if (!failed) sweep(OUT);
// after a failure the old entries stay, so the next run still knows the files they made
writeFileSync(cachePath, JSON.stringify(failed ? { ...cache, ...next } : next));

for (const w of warnings) console.log(`warn  ${w}`);
console.log(`\n${Object.keys(next).length} files, ${kb(before)} -> ${kb(after)}${removed ? `, ${removed} old files removed` : ''}${failed ? `, ${failed} FAILED` : ''}`);
if (needsModels && GEOMETRY !== 'none') {
  console.log('The models use EXT_meshopt_compression' + (GEOMETRY === 'quantized' ? ' and KHR_mesh_quantization' : '') +
    ': the game\'s loader needs the meshopt decoder (three.js: loader.setMeshoptDecoder(MeshoptDecoder)). See SKILL.md.');
}
process.exit(failed ? 1 : 0);
