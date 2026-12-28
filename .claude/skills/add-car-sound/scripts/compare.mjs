// Compare a car's synthesised timbre with recordings, and optionally search for better `voices`.
// Usage: node compare.mjs --car <id> --segments segs.json [--fit] [--wav dir]
// segs.json: [{ "file": "...", "start": 12, "dur": 3, "rpm": 700, "throttle": 0, "valve": 0, "view": 0 }]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { args, die, loadApp, findRepo, decode, envelope, orders, crest, beats, render, writeWav, rms, BANDS, SR } from './lib.mjs';
const a = args(), { CARS, engineCore } = loadApp(a.repo || findRepo()), car = CARS[a.car];
if (!car) die(`unknown car "${a.car}". Known: ${Object.keys(CARS).join(', ')}`);
if (!a.segments) die('missing --segments');
const segs = JSON.parse(fs.readFileSync(a.segments, 'utf8')), cache = {};
if (!Array.isArray(segs) || !segs.length) die('segments file must be a non-empty list');
for (const s of segs) { if (!(s.rpm > 300 && s.rpm <= car.redline)) die(`rpm ${s.rpm} outside this car's range`);
  const x = cache[s.file] ??= decode(s.file); s.x = x.subarray(Math.round(s.start * SR), Math.round((s.start + s.dur) * SR)); s.ref = envelope(s.x); s.ord = orders(s.x, s.rpm, car.cyl); s.crest = crest(s.x); s.beats = s.throttle ? null : beats(s.x, s.rpm, car.cyl);
  // Lavalier, phone and compressed audio stop abruptly somewhere: above that, the recording says nothing about the car
  s.top = BANDS.findIndex((f, i) => f >= 2000 && i >= 2 && s.ref[i - 2] - s.ref[i] > 12); if (s.top < 0) s.top = BANDS.length; }
const diff = (e, s) => { const d = e.map((v, i) => v - s.ref[i]), m = d.slice(0, s.top).reduce((p, v) => p + v, 0) / s.top; return d.map((v, i) => i < s.top ? v - m : NaN); };
const rough = (o, s) => o && s.ord ? Math.sqrt(o.reduce((p, v, i) => p + Math.min((v - s.ord[i]) ** 2, 625), 0) / o.length) : NaN;
const dist = c => segs.map(s => { const y = render(engineCore, c, s), d = diff(envelope(y), s); d.rough = rough(orders(y, s.rpm, car.cyl), s); d.crest = crest(y); d.beats = s.beats && beats(y, s.rpm, car.cyl); return d; });
const err = D => { const v = D.flat().filter(Number.isFinite); return Math.sqrt(v.reduce((p, x) => p + Math.min(x * x, 225), 0) / v.length); };   // one odd band cannot dominate
const table = D => { console.log('   Hz  ' + segs.map((s, i) => `#${i + 1}`.padStart(7)).join('') + '     mean'); BANDS.forEach((f, i) => { const r = D.map(d => d[i]), u = r.filter(Number.isFinite), m = u.length ? u.reduce((p, v) => p + v, 0) / u.length : NaN; console.log(String(Math.round(f)).padStart(5) + '  ' + [...r, m].map((v, k) => (Number.isFinite(v) ? (v > 0 ? '+' : '') + v.toFixed(1) : '-').padStart(k === r.length ? 9 : 7)).join('')); });
  D.forEach((d, i) => console.log(`#${i + 1} rhythm gap ${d.rough.toFixed(1)} dB, crest ${d.crest.toFixed(1)} dB (recording ${segs[i].crest.toFixed(1)})` + (d.beats ? `, beat to beat: random ${d.beats.random.toFixed(2)} (${segs[i].beats.random.toFixed(2)}), pattern ${d.beats.pattern.toFixed(2)} (${segs[i].beats.pattern.toFixed(2)})` : ''))); };

console.log(`${car.name}: synth minus recording, dB per third-octave (+ = synth too loud there)`);
segs.forEach((s, i) => { if (s.top < BANDS.length) console.log(`  #${i + 1}: the recording drops abruptly near ${Math.round(BANDS[s.top - 1])} Hz, ignored above (-)`); });
segs.forEach((s, i) => console.log(`  #${i + 1} ${path.basename(s.file)} at ${s.start} s, ${s.rpm} rpm, throttle ${s.throttle || 'idle'}, valve ${s.valve ?? 0}, view ${s.view ?? 0}`));
const D0 = dist(car), e0 = err(D0); table(D0); console.log(`\nOverall gap: ${e0.toFixed(2)} dB`);

let best = car;
if (a.fit) {
  // Idle recordings say nothing about driving, yet the same resonances shape both. Hold the car's present driving sound as an anchor,
  // otherwise a richer idle is paid for with a harsh, diesel-like engine at normal speeds
  const fitSegs = [...segs]; if (!segs.some(s => s.throttle)) for (const [r, throttle] of [[0.3, 0.3], [0.5, 0.8]]) { const s = { rpm: Math.round(car.redline * r), throttle, valve: segs[0].valve ?? 0, view: segs[0].view ?? 0, anchor: 1, top: BANDS.length };
    const y = render(engineCore, car, { ...s, render: 0.9 }, 1.3); s.ref = envelope(y); s.ord = null; s.beats = null; fitSegs.push(s); }
  // Passages are independent: each thread renders its share, leaving two cores to the rest of the machine
  const nw = Math.max(1, Math.min(fitSegs.length, 6, os.cpus().length - 2)), lib = new URL('./lib.mjs', import.meta.url).href;
  const code = `const { parentPort: p, workerData: w } = require('node:worker_threads');
    const ready = import(w.lib).then(m => ({ m, ...m.loadApp(w.repo) }));
    p.on('message', async set => { const { m, CARS, engineCore } = await ready; p.postMessage(w.segs.map(s => { const c = CARS[w.id], y = m.render(engineCore, { ...c, ...set }, { ...s, render: Math.min(3, Math.max(0.9, 1300 / s.rpm)) }, s.throttle ? 1.3 : 2); return [m.envelope(y), m.orders(y, s.rpm, c.cyl), s.throttle ? null : m.beats(y, s.rpm, c.cyl)]; })); });`;
  const pool = Array.from({ length: nw }, (_, k) => { const idx = fitSegs.map((_, i) => i).filter(i => i % nw === k);
    const w = new Worker(code, { eval: true, workerData: { lib, repo: a.repo || findRepo(), id: a.car, segs: idx.map(i => { const { rpm, throttle, valve, view } = fitSegs[i]; return { rpm, throttle, valve, view }; }) } });
    w.on('error', e => die('fit thread: ' + e.message)); return { w, idx }; });
  const quick = async c => { const D = []; await Promise.all(pool.map(({ w, idx }) => new Promise(r => { w.once('message', E => { E.forEach((e, j) => { const s = fitSegs[idx[j]]; D[idx[j]] = diff(e[0], s); D[idx[j]].rough = rough(e[1], s); D[idx[j]].life = s.beats && e[2] ? Math.abs(Math.log(e[2].random / s.beats.random)) + Math.abs(Math.log(e[2].pattern / s.beats.pattern)) : NaN; }); r(); }); w.postMessage({ voices: c.voices, bankMix: c.bankMix || 0, idleRough: c.idleRough }); }))); return D; };
  const cols = [0, 1].filter(v => segs.some(s => (s.valve ?? 0) === v)), clone = c => ({ ...c, voices: c.voices.map(v => [...v]) });
  // Pull towards the starting point: a recording also contains its microphone and its street, which must not be copied
  const mean = v => v.length ? v.reduce((p, x) => p + x, 0) / v.length : 0;
  const cost = async c => { const D = await quick(c); return err(D.slice(0, segs.length)) + (fitSegs.length > segs.length ? 0.7 * err(D.slice(segs.length)) : 0) + 0.35 * mean(D.map(d => d.rough).filter(Number.isFinite)) + 1.5 * mean(D.map(d => d.life).filter(Number.isFinite)) + 2 * Math.max(0, (c.bankMix || 0) - 0.3) + 0.12 * c.voices.reduce((p, v, i) => p + Math.abs(v[2] - car.voices[i][2]) + Math.abs(v[3] - car.voices[i][3]), 0) / c.voices.length; };
  // Idle roughness: random part, and a fixed difference between cylinders with no regular alternation
  const life = engineCore.toString().includes('car.idleRough') && segs.some(s => s.beats), was = car.idleRough, form = Array.from({ length: car.cyl }, (_, i) => Math.sin(2.4 * i + 1) * 1.4);
  const shape = v => ({ cycle: +v.cycle.toFixed(3), cyl: was && Math.max(...was.cyl.map(Math.abs)) > 0 ? was.cyl.map(x => +(x * v.pattern / rms(was.cyl)).toFixed(3)) : form.map(x => +(x * v.pattern).toFixed(3)) });
  if (life) { const v = { cycle: was?.cycle ?? 0.1, pattern: was ? rms(was.cyl) : 0.08 }; best = { ...car, rough: v, idleRough: shape(v) }; }
  else if (segs.some(s => s.beats)) console.log('\n(this app has no idleRough: see references/engine-idle.md to give an idle its life)');
  let c0 = await cost(best), stepG = 0.8, stepF = 0.16; const t = Date.now();
  while (stepG > 0.08 && Date.now() - t < 45000) { let moved = false;
    for (let i = 0; i < car.voices.length; i++) for (const move of [...cols.map(k => ['g', k]), ['f'], ['q']]) for (const d of [1, -1]) { const c = clone(best), v = c.voices[i];
      if (move[0] === 'g') { const k = move[1]; v[2 + k] = Math.max(-0.95, Math.min(3.5, v[2 + k] + d * stepG)); if (cols.length === 1) v[3 - k] = Math.max(-0.95, Math.min(3.5, v[3 - k] + d * stepG / 2)); }
      else if (move[0] === 'f') v[0] = Math.max(car.voices[i][0] / 1.5, Math.min(car.voices[i][0] * 1.5, v[0] * 2 ** (d * stepF)));
      else v[1] = Math.max(0.5, Math.min(6, v[1] * 2 ** (d * stepF * 2)));
      const q = await cost(c); if (q < c0 - 0.01) { c0 = q; best = c; moved = true; break; } }
    for (const d of [1, -1]) { const c = { ...best, bankMix: Math.max(0, Math.min(0.6, (best.bankMix || 0) + d * stepG / 4)) }, q = await cost(c); if (q < c0 - 0.01) { c0 = q; best = c; moved = true; break; } }
    if (life) for (const k of ['cycle', 'pattern']) for (const d of [1, -1]) { const v = { ...best.rough, [k]: Math.max(0, Math.min(0.3, best.rough[k] + d * stepG / 8)) }, c = { ...best, rough: v, idleRough: shape(v) }, q = await cost(c); if (q < c0 - 0.01) { c0 = q; best = c; moved = true; break; } }
    if (!moved) { stepG /= 2; stepF /= 2; } }
  for (const { w } of pool) w.terminate();
  if (stepG > 0.08) console.log('\n(stopped at 45 s: paste the result, then run --fit again to refine)');
  const r = v => [Math.round(v[0]), +v[1].toFixed(2), +v[2].toFixed(2), +v[3].toFixed(2)]; best = { ...best, voices: best.voices.map(r).sort((p, q) => p[0] - q[0]) };
  const D1 = dist(best); console.log('\nAfter fitting `voices`:'); table(D1); console.log(`\nOverall gap: ${e0.toFixed(2)} -> ${err(D1).toFixed(2)} dB\n    voices: ${JSON.stringify(best.voices).replaceAll(',', ', ')},\n    bankMix: ${+(best.bankMix || 0).toFixed(2)},` + (life ? `\n    idleRough: { cycle: ${best.idleRough.cycle}, cyl: [${best.idleRough.cyl.join(', ')}] },` : ''));
  if (cols.length === 1) console.log(`WARNING: only valve ${cols[0]} was measured. The other gain column was moved half as far, by guesswork: run levels.mjs after pasting.`);
}
if (a.wav) { fs.mkdirSync(a.wav, { recursive: true }); const even = x => { const k = 0.12 / (rms(x) || 1); return Float32Array.from(x, v => v * k); };
  // recording, short silence, synth: same loudness, so the ear judges timbre only
  segs.forEach((s, i) => { const p = even(s.x.subarray(0, 4 * SR)), q = even(render(engineCore, best, { ...s, render: 4 })), o = new Float32Array(p.length + SR / 2 + q.length); o.set(p); o.set(q, p.length + SR / 2); const f = path.join(a.wav, `${a.car}-${i + 1}-${s.rpm}rpm-recording-then-synth.wav`); writeWav(f, o); console.log('Listen: ' + f); }); }
