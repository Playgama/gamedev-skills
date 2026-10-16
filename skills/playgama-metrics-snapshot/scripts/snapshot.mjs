#!/usr/bin/env node
// A verifiable snapshot of a game's Playgama telemetry: the MCP's JSON answers saved byte for byte, and a manifest that
// says which tool and arguments made each one, when, its period, its freshness and its SHA-256. Another agent can then
// find the source of every number, check its period, and see which pages were never fetched.
//
//   node snapshot.mjs init --app <applicationId> --from 2026-10-01 --to 2026-10-14 [--question "..."] [--root analytics-data] [--track]
//        a new folder <root>/<from>_<to> (-2, -3… when taken: an earlier snapshot is never overwritten) with
//        manifest.json and a README.md to fill in. Keeps <root>/ out of git, unless the project already tracks it or
//        --track is given: the answers can hold player and session refs
//   node snapshot.mjs add <snapshot> <answer.json> --tool <tool name> --args '<the call's arguments as JSON>' [--name <label>] [--at <ISO time>]
//        files the answer as NN-<tool>[-<label>].json, byte for byte, and records it. Prints its period, when it was
//        processed, its warnings and any page left unfetched. --at is when the call was made (default: now)
//   node snapshot.mjs verify <snapshot>
//        every file parses and matches its size and hash, nothing in the folder is unrecorded, no argument looks like a
//        secret, the README is filled in; lists the pages not fetched and the answers processed before their period
//        ended. Exits 1 when something is wrong.
//
// --args takes JSON, or @file.json (easier in PowerShell). Needs Node 18+. Works on macOS, Linux and Windows.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const flag = (n) => { const i = argv.indexOf('--' + n); return i >= 0 ? !!argv.splice(i, 1) : false; };
const die = (msg, code = 1) => { console.error(msg); process.exit(code); };
const USAGE = 'usage: node snapshot.mjs init --app <id> --from <YYYY-MM-DD> --to <YYYY-MM-DD> | add <snapshot> <answer.json> --tool <name> --args <json> | verify <snapshot>';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const writeJson = (f, v) => writeFileSync(f, JSON.stringify(v, null, 2) + '\n');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// argument names that must never be stored: the MCP authenticates by itself, a token in an argument is a leak
const SECRET = /token|secret|password|passwd|authorization|api_?key|cookie|session_?key/i;

// what the answer says about itself, wherever the field sits: the telemetry tools answer schema_version, period
// (from, to_exclusive), generated_at, overview.processed_at, warnings, and events_page.next_cursor or page.next_cursor
function facts(json) {
  const f = { schema_version: null, application_id: null, period: null, generated_at: null, processed_at: [], warnings: [], cursors: [] };
  const walk = (v, at) => {
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${at}[${i}]`)); return; }
    if (!v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) {
      const p = at ? `${at}.${k}` : k;
      if (k === 'schema_version' && f.schema_version == null) f.schema_version = x;
      else if (k === 'application_id' && f.application_id == null) f.application_id = x;
      else if (k === 'period' && x && typeof x === 'object' && !f.period) f.period = x;
      else if (k === 'generated_at' && !f.generated_at) f.generated_at = x;
      else if (k === 'processed_at' && x) f.processed_at.push({ path: p, value: x });
      else if (/^warnings?$/i.test(k) && x != null && !(Array.isArray(x) && !x.length)) f.warnings.push({ path: p, value: x });
      else if (/^next_?cursor$/i.test(k) && x) f.cursors.push({ path: p, value: x });
      walk(x, p);
    }
  };
  walk(json, '');
  return f;
}

// an answer processed before its period ended leaves out the hours after processing
function staleness(f) {
  const end = f.period && (f.period.to_exclusive || f.period.to);
  if (!end || !f.processed_at.length) return null;
  const first = f.processed_at.map((x) => x.value).sort()[0];
  return Date.parse(first) < Date.parse(end) ? `processed at ${first}, before the period ends (${end}): the time after that is missing` : null;
}

function secretKeys(v, at = '') {
  if (!v || typeof v !== 'object') return [];
  return Object.entries(v).flatMap(([k, x]) => [...(SECRET.test(k) ? [at + k] : []), ...secretKeys(x, `${at}${k}.`)]);
}

const git = (cwd, args) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();

const [cmd] = argv.splice(0, 1);

if (cmd === 'init') {
  const app = arg('app'), from = arg('from'), to = arg('to'), question = arg('question', '');
  const root = path.resolve(arg('root', 'analytics-data'));
  const track = flag('track');
  if (!app || !DAY.test(from || '') || !DAY.test(to || '')) die(USAGE, 2);
  if (from > to) die(`--from ${from} is after --to ${to}`, 2);

  let dir = path.join(root, `${from}_${to}`);
  for (let n = 2; existsSync(dir); n++) dir = path.join(root, `${from}_${to}-${n}`);
  mkdirSync(dir, { recursive: true });
  writeJson(path.join(dir, 'manifest.json'), {
    manifest_version: 1, application_id: app, period: { from, to, dates: 'inclusive, UTC' }, question,
    created_at: new Date().toISOString(), files: [],
  });
  writeFileSync(path.join(dir, 'README.md'), `# Telemetry snapshot: ${from} to ${to} (UTC)

Every TODO below is filled in before the snapshot is used; \`node snapshot.mjs verify\` refuses one that still has any.

- **Game:** TODO the title and \`${app}\`
- **Period:** ${from} to ${to}, inclusive, UTC. TODO the latest processed time the answers report, and whether the last day is complete
- **Build:** TODO the published build and version in this period, its commit, when it went live; any mix of \`build\` / \`game_version\` values
- **Questions:** ${question || 'TODO what this snapshot was taken to answer'}

## What is here

TODO one line per file: what it answers, and its unit (events, sessions or players).

## Not fetched

TODO pages left unfetched (\`verify\` lists their cursors) and why they cannot change the conclusion; tools not called.

## Limitations

TODO traffic mix, small samples (under 30 sessions with performance samples is not reliable), unknown or dirty builds,
anything the answers flag in their warnings. The answers are preaggregated views, not every player's events.
`);
  console.log(path.relative(process.cwd(), dir) || '.');

  // the answers can hold pseudonymized player and session refs: keep the folder out of commits unless the project
  // already keeps its snapshots in git
  const parent = path.dirname(root);
  let top = null;
  try { top = git(parent, ['rev-parse', '--show-toplevel']); } catch { /* not in a git repository, or no git */ }
  if (top && !track) {
    const rel = path.relative(top, root).split(path.sep).join('/');
    let tracked = '', ignored = false;
    try { tracked = git(top, ['ls-files', '--', rel]); } catch { /* nothing tracked */ }
    try { git(top, ['check-ignore', '-q', `${rel}/x.json`]); ignored = true; } catch { /* not ignored */ }
    if (tracked) console.log(`warn: ${rel}/ is tracked in git here; check the answers for player refs before committing`);
    else if (!ignored) {
      const gi = path.join(top, '.gitignore');
      const head = existsSync(gi) && !readFileSync(gi, 'utf8').endsWith('\n') ? '\n' : '';
      appendFileSync(gi, `${head}\n# raw Playgama telemetry answers: they can hold player and session refs\n/${rel}/\n`);
      console.log(`added /${rel}/ to ${path.relative(process.cwd(), gi) || '.gitignore'}`);
    }
  }
} else if (cmd === 'add') {
  const tool = arg('tool'), label = arg('name', ''), at = arg('at', new Date().toISOString());
  let rawArgs = arg('args');
  const [snap, answer] = argv;
  if (!snap || !answer || !tool || rawArgs == null) die(USAGE, 2);
  const mf = path.join(snap, 'manifest.json');
  if (!existsSync(mf)) die(`${snap} has no manifest.json: make the snapshot with "node snapshot.mjs init" first`);
  if (Number.isNaN(Date.parse(at))) die(`--at ${at} is not a time`, 2);

  if (rawArgs.startsWith('@')) rawArgs = readFileSync(rawArgs.slice(1), 'utf8');
  let args;
  try { args = JSON.parse(rawArgs); } catch (e) { die(`--args is not JSON: ${e.message}`, 2); }
  const leaks = secretKeys(args);
  if (leaks.length) die(`--args holds ${leaks.join(', ')}: credentials never go into a snapshot. Leave them out.`);

  const buf = readFileSync(answer);
  let json;
  try { json = JSON.parse(buf.toString('utf8')); } catch (e) {
    die(`${answer} is not JSON (${e.message}). Save the tool's answer exactly as it came, with nothing around it.`);
  }
  const manifest = readJson(mf);
  const f = facts(json);
  const game = args.applicationId || f.application_id;
  if (game && game !== manifest.application_id) die(`this answer is about ${game}, the snapshot about ${manifest.application_id}`);

  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const name = `${String(manifest.files.length + 1).padStart(2, '0')}-${tool}${slug ? '-' + slug : ''}.json`;
  const dest = path.join(snap, name);
  // an answer saved straight into the snapshot is moved into its name, so nothing is left unrecorded
  if (path.resolve(path.dirname(answer)) === path.resolve(snap)) renameSync(answer, dest); else copyFileSync(answer, dest);

  const stale = staleness(f);
  manifest.files.push({
    file: name, tool, args, retrieved_at: new Date(at).toISOString(), bytes: buf.length, sha256: sha256(buf),
    schema_version: f.schema_version, period: f.period, generated_at: f.generated_at,
    processed_at: f.processed_at.map((x) => x.value), warnings: f.warnings, next_cursors: f.cursors, ...(stale ? { note: stale } : {}),
  });
  writeJson(mf, manifest);

  const period = f.period ? `${f.period.from || '?'} .. ${f.period.to_exclusive || f.period.to || '?'}` : 'no period';
  console.log(`${name}  schema ${f.schema_version ?? '?'}  ${period}`);
  if (stale) console.log(`  ${stale}`);
  for (const w of f.warnings) console.log(`  warning at ${w.path}: ${JSON.stringify(w.value).slice(0, 200)}`);
  for (const c of f.cursors) console.log(`  more at ${c.path}: fetch it only if it can change the conclusion`);
} else if (cmd === 'verify') {
  const [snap] = argv;
  if (!snap) die(USAGE, 2);
  const rows = [];
  const check = (ok, what, level = 'NO') => rows.push({ ok, what, level });
  let manifest;
  try { manifest = readJson(path.join(snap, 'manifest.json')); } catch (e) { die(`NO    manifest.json: ${e.message}`); }

  const listed = new Set();
  for (const e of manifest.files) {
    listed.add(e.file);
    const p = path.join(snap, e.file);
    if (!existsSync(p)) { check(false, `${e.file} is missing`); continue; }
    const buf = readFileSync(p);
    let parses = true;
    try { JSON.parse(buf.toString('utf8')); } catch { parses = false; }
    check(parses && buf.length === e.bytes && sha256(buf) === e.sha256,
      `${e.file}${!parses ? ' does not parse' : buf.length !== e.bytes || sha256(buf) !== e.sha256 ? ' changed since it was saved' : ''}`);
    const leaks = secretKeys(e.args);
    if (leaks.length) check(false, `${e.file}: its arguments hold ${leaks.join(', ')}`);
  }
  for (const f of readdirSync(snap)) {
    if (f.endsWith('.json') && f !== 'manifest.json' && !listed.has(f)) check(false, `${f} is not in the manifest: add it with "snapshot.mjs add"`);
  }
  if (!manifest.files.length) check(false, 'no answers recorded yet');

  const readme = path.join(snap, 'README.md');
  const todo = existsSync(readme) ? (readFileSync(readme, 'utf8').match(/\bTODO\b/g) || []).length : -1;
  check(todo === 0, todo < 0 ? 'README.md is missing' : todo ? `README.md still has ${todo} TODO` : 'README.md filled in');

  // a cursor counts as followed when a later call of the same tool passed it on
  const passed = new Set(manifest.files.flatMap((e) => Object.values(e.args || {}).filter((v) => typeof v === 'string')));
  for (const e of manifest.files) {
    for (const c of e.next_cursors || []) {
      if (!passed.has(c.value)) check(false, `${e.file}: ${c.path} not fetched. Say so in README.md under "Not fetched"`, 'warn');
    }
    if (e.note) check(false, `${e.file}: ${e.note}`, 'warn');
    for (const w of e.warnings || []) check(false, `${e.file}: warning at ${w.path}`, 'warn');
  }
  const refs = manifest.files.filter((e) => /"(user_?ref|userRef|session_?ref|sessionRef)"/.test(readFileSync(path.join(snap, e.file), 'utf8')));
  if (refs.length) check(false, `${refs.map((e) => e.file).join(', ')}: player or session refs. Keep them out of commits and out of derived tables`, 'warn');

  for (const r of rows) console.log(`${r.ok ? 'ok  ' : r.level === 'warn' ? 'warn' : 'NO  '}  ${r.what}`);
  const bad = rows.filter((r) => !r.ok && r.level === 'NO').length;
  console.log(bad ? `\n${bad} to fix in ${snap}` : `\n${snap}: ${manifest.files.length} answers, verified`);
  process.exit(bad ? 1 : 0);
} else {
  die(USAGE, 2);
}
