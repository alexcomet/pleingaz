// Shared helpers: load the app's engine, decode audio, measure spectra. Node only, no packages.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';

export const SR = 48000;
export const die = m => { console.error('ERROR: ' + m); process.exit(1); };

/** --key value and --flag; everything else lands in _ */
export function args(argv = process.argv.slice(2)) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { o._.push(argv[i]); continue; }
    const k = argv[i].slice(2), v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) o[k] = true; else { o[k] = v; i++; }
  }
  return o;
}

export function findRepo(dir = process.cwd()) {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    const f = path.join(d, 'index.html');
    if (fs.existsSync(f) && fs.readFileSync(f, 'utf8').includes('function engineCore')) return d;
    if (d === path.dirname(d)) die('Plein Gaz not found: run this inside the repository, or pass --repo');
  }
}

/** Same extraction as tests/render.mjs, so we measure exactly what ships. */
export function loadApp(repo = findRepo()) {
  const html = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
  const js = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
  const cut = (a, b) => { const i = js.indexOf(a), j = js.indexOf(b); if (i < 0 || j < 0) die(`marker missing in index.html: ${i < 0 ? a : b}`); return js.slice(i, j); };
  const src = cut('const CARS', '/* ===================================================================\n   engineCore') + cut('function engineCore', '/* Processeur');
  try { return vm.runInThisContext('(()=>{' + src + ';return{CARS,engineCore}})()'); } catch (e) { die(`index.html does not parse (${e.message}). After adding a car, look for a missing comma between entries.`); }
}

/** Any audio file -> mono Float32Array at 48 kHz, via macOS afconvert or ffmpeg. */
export function decode(file) {
  if (!fs.existsSync(file)) die('no such file: ' + file);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-')), out = path.join(dir, 'a.wav');
  const tries = [
    ['afconvert', ['-f', 'WAVE', '-d', `LEF32@${SR}`, '-c', '1', '--mix', path.resolve(file), out]],
    ['ffmpeg', ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-i', path.resolve(file), '-vn', '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_f32le', out]]
  ];
  try {
    const why = [];
    for (const [cmd, a] of tries) {
      const r = spawnSync(cmd, a, { encoding: 'utf8' });
      if (!r.error && r.status === 0) return readFloatWav(out);
      why.push(`${cmd}: ${r.error ? r.error.code : (r.stderr || r.stdout).trim().slice(0, 200)}`);
    }
    die('cannot decode ' + file + '\n  ' + why.join('\n  '));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function readFloatWav(f) {
  const b = fs.readFileSync(f);
  for (let p = 12; p + 8 <= b.length;) {
    const id = b.toString('latin1', p, p + 4), n = b.readUInt32LE(p + 4);
    if (id === 'data') { const len = Math.min(n, b.length - p - 8) >> 2, x = new Float32Array(len); for (let i = 0; i < len; i++) x[i] = b.readFloatLE(p + 8 + i * 4); return x; }
    p += 8 + n + (n & 1);
  }
  die('decoded file has no audio data');
}

export function writeWav(file, x) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF'); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2);
  fs.writeFileSync(file, b);
}

export const rms = x => { let a = 0; for (const v of x) a += v * v; return Math.sqrt(a / (x.length || 1)); };
export const db = v => 20 * Math.log10(Math.max(v, 1e-9));

const tables = new Map();
/** Hann-windowed power spectrum of the n samples starting at `at`. */
export function power(x, at, n) {
  let t = tables.get(n);
  if (!t) {
    const rev = new Uint32Array(n), bits = Math.log2(n); for (let i = 0; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | ((i & 1) << (bits - 1));
    t = { rev, cos: Float64Array.from({ length: n / 2 }, (_, i) => Math.cos(2 * Math.PI * i / n)), sin: Float64Array.from({ length: n / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / n)), win: Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)) };
    tables.set(n, t);
  }
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[t.rev[i]] = (x[at + i] || 0) * t.win[i];
  for (let l = 2; l <= n; l <<= 1) { const h = l >> 1, st = n / l;
    for (let i = 0; i < n; i += l) for (let k = 0; k < h; k++) { const c = t.cos[k * st], s = t.sin[k * st], a = i + k, b = a + h, r = re[b] * c - im[b] * s, m = re[b] * s + im[b] * c; re[b] = re[a] - r; im[b] = im[a] - m; re[a] += r; im[a] += m; } }
  const p = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) p[i] = re[i] * re[i] + im[i] * im[i];
  return p;
}

/** Third-octave centres, 50 Hz to 8 kHz. */
export const BANDS = Array.from({ length: 23 }, (_, i) => 1000 * 2 ** ((i - 13) / 3));
/** Third-octave levels in dB, mean removed: the shape of the sound, whatever the recording level. */
export function envelope(x) {
  const n = 16384, sum = new Float64Array(n / 2);
  if (x.length < n) die('segment too short (0.35 s minimum)');
  for (let at = 0; at + n <= x.length; at += n / 2) { const p = power(x, at, n); for (let i = 0; i < sum.length; i++) sum[i] += p[i]; }
  const e = BANDS.map(f => { let a = 0; for (let i = Math.max(1, Math.round(f * 2 ** (-1 / 6) * n / SR)); i <= f * 2 ** (1 / 6) * n / SR; i++) a += sum[i]; return 10 * Math.log10(a + 1e-12); });
  const m = e.reduce((a, b) => a + b) / e.length; return e.map(v => v - m);
}

/**
 * Engine speed in one window. Firing frequency = rpm * cylinders / 120 (four-stroke).
 * Score = harmonics of that frequency minus the gaps between them, so that half and double speeds lose.
 */
export function rpmAt(x, at, n, cyl, lo, hi) {
  const p = power(x, at, n), L = Float64Array.from(p, v => 10 * Math.log10(v + 1e-12)), h = SR / n;
  const peak = f => { const c = f / h, w = Math.max(1, c * 0.006); let m = -200; for (let i = Math.max(1, Math.floor(c - w)); i <= Math.ceil(c + w); i++) if (L[i] > m) m = L[i]; return m; };
  const all = [];
  for (let r = lo; r <= hi; r *= 1.004) {
    const f = r * cyl / 120; let s = 0, w = 0;
    for (let k = 1; k <= 8 && k * f < 3000; k++) { const g = 1 / Math.sqrt(k); s += g * (peak(k * f) - (peak((k - 0.5) * f) + peak((k + 0.5) * f)) / 2); w += g; }
    all.push([r, w ? s / w : 0]);
  }
  all.sort((a, b) => b[1] - a[1]);
  // Uneven banks (flat-6, V8) add lines halfway between the firing harmonics, which can pass for half the speed.
  // Then every other line is clearly weaker: take the double.
  const twice = r => { const f = r * cyl / 120; let d = 0, w = 0; for (let k = 1; k <= 7 && (k + 1) * f < 3000; k += 2) { d += (peak((k + 1) * f) + (k > 1 ? peak((k - 1) * f) : peak((k + 1) * f))) / 2 - peak(k * f); w++; } return w ? d / w : 0; };
  let best = all[0]; const weak = twice(best[0]);
  if (weak > 6 && best[0] * 2 <= hi) best = [best[0] * 2, best[1]];
  // Sharpen: each harmonic's exact position, by parabola, gives the speed more precisely than the search grid
  let num = 0, den = 0; const f0 = best[0] * cyl / 120;
  for (let k = 1; k <= 8 && k * f0 < 3000; k++) { const c = k * f0 / h, w = Math.max(1.5, c * 0.02); let m = Math.max(2, Math.floor(c - w)); for (let i = m; i <= Math.ceil(c + w); i++) if (L[i] > L[m]) m = i;
    if (L[m] < L[m - 1] || L[m] < L[m + 1]) continue; const q = L[m - 1] - 2 * L[m] + L[m + 1], pos = m + (q ? 0.5 * (L[m - 1] - L[m + 1]) / q : 0); num += pos * h * k; den += k * k; }
  const rpm = den ? num / den * 120 / cyl : best[0];
  const alt = all.find(a => Math.abs(a[0] / best[0] - 1) > 0.06) || [0, 0];
  return { rpm: Math.abs(rpm / best[0] - 1) < 0.03 ? rpm : best[0], score: best[1], alt: alt[0], altScore: alt[1] };
}

/** Peak against average level: a lumpy idle is high, a smooth hum is low. */
export const crest = x => { let m = 0; for (const v of x) if (Math.abs(v) > m) m = Math.abs(v); return db(m) - db(rms(x)); };

/** Resample on crank angle, 2048 points per engine cycle, following the speed as it wanders. */
function toAngle(x, rpm, cyl) {
  const n = 16384, h = SR / n, tr = []; let f = rpm * cyl / 120;
  for (let at = 0; at + n <= x.length; at += 2400) { const p = power(x, at, n); let m = Math.max(2, Math.floor(f * 0.95 / h)); for (let i = m; i <= f * 1.05 / h; i++) if (p[i] > p[m]) m = i;
    const L = i => Math.log(p[i] + 1e-20), q = L(m - 1) - 2 * L(m) + L(m + 1), g = (m + (q ? Math.max(-0.5, Math.min(0.5, 0.5 * (L(m - 1) - L(m + 1)) / q)) : 0)) * h; f += (g - f) * 0.6; tr.push([at + n / 2, f]); }
  if (!tr.length) return null;
  const M = 2048, o = []; let ph = 0, k = 0, j = 0;
  for (let i = 0; i < x.length - 1; i++) { while (j < tr.length - 2 && i > tr[j + 1][0]) j++; const a = tr[j], b = tr[j + 1] || a, u = b === a ? 0 : Math.max(0, Math.min(1, (i - a[0]) / (b[0] - a[0]))), d = (a[1] + (b[1] - a[1]) * u) / cyl / SR;
    while (k / M < ph + d) { o.push(x[i] + (x[i + 1] - x[i]) * (k / M - ph) / d); k++; } ph += d; }
  return Float32Array.from(o);
}

/**
 * Rhythm: level of each half-order of the crankshaft, in dB, mean removed. Order `cyl` of the cycle is the firing note;
 * the lines between its multiples come from unequal cylinders and banks, and make the burble that band levels cannot show.
 * The sound is resampled on crank angle first, because a real idle wanders and would blur the lines.
 */
export function orders(x, rpm, cyl) {
  const y = toAngle(x, rpm, cyl), M = 2048, N = 8 * M;
  if (!y || y.length < N) return null;                       // fewer than eight engine cycles
  const sum = new Float64Array(N / 2); for (let at = 0; at + N <= y.length; at += 2 * M) { const p = power(y, at, N); for (let i = 0; i < sum.length; i++) sum[i] += p[i]; }
  const e = Array.from({ length: 3 * cyl }, (_, i) => 10 * Math.log10(sum[8 * i + 7] + sum[8 * i + 8] + sum[8 * i + 9] + 1e-12)), m = e.reduce((a, b) => a + b) / e.length; return e.map(v => v - m);
}

/**
 * Life of an idle, in dB: `random` = how much the same cylinder differs from one cycle to the next,
 * `pattern` = how much cylinders differ from each other, always the same way. A synth that repeats itself has a low `random`.
 */
export function beats(x, rpm, cyl) {
  const y = toAngle(x, rpm, cyl); if (!y) return null; const M = 2048, C = Math.floor(y.length / M), w = M / cyl; if (C < 8) return null;
  const A = Array.from({ length: C }, (_, c) => Array.from({ length: cyl }, (_, k) => { const p = c * M + Math.round(k * w); return db(rms(y.subarray(p, p + Math.round(w)))); }));
  const row = A.map(r => r.reduce((p, v) => p + v, 0) / cyl), col = Array.from({ length: cyl }, (_, k) => A.reduce((p, r, c) => p + r[k] - row[c], 0) / C);
  const sd = v => Math.sqrt(v.reduce((p, q) => p + q * q, 0) / v.length);
  return { random: sd(A.flatMap((r, c) => r.map((v, k) => v - row[c] - col[k]))), pattern: sd(col) };
}

/** Render the synth in the state a recording was made in, compression and phone mode off. */
export function render(engineCore, car, seg, warm = 3) {
  const e = engineCore(SR, car), L = new Float32Array(128), R = new Float32Array(128);
  const idle = !seg.throttle;
  Object.assign(e.set, { phone: 0, dry: 1, pops: 0, valve: seg.valve ?? 0, view: seg.view ?? 0 });
  if (idle) e.set.idle = seg.rpm;
  const run = s => { const n = Math.round(s * SR / 128), o = new Float32Array(n * 128); for (let i = 0; i < n; i++) { e.process(L, R, 128); for (let k = 0; k < 128; k++) o[i * 128 + k] = (L[k] + R[k]) / 2; } return o; };
  e.start(); run(warm);
  if (!idle) { e.set.hold = seg.rpm; e.set.raw = seg.throttle; run(Math.min(1, warm / 2)); }
  return run(seg.render ?? 1.5);
}
