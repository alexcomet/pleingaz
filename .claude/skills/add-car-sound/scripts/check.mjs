// Structural checks on a car entry, before running the slower repository tests.
// Usage: node check.mjs <car id>
import { args, die, loadApp, findRepo } from './lib.mjs';
const a = args(), { CARS } = loadApp(a.repo || findRepo()), c = CARS[a._[0]]; if (!c) die(`unknown car. Known: ${Object.keys(CARS).join(', ')}`);
let bad = 0; const ok = (t, m) => { console.log((t ? 'OK    ' : 'FAIL  ') + m); if (!t) bad++; }, N = c.cyl, len = (k, n) => ok(c[k]?.length === n, `${k}: ${n} values`);
const optional = new Set(['turbo', 'diesel', 'bankMix', 'coldIdle', 'idleRough']), every = Object.values(CARS).filter(o => o !== c);
const missing = Object.keys(every[0]).filter(k => !optional.has(k) && every.every(o => k in o) && !(k in c)); ok(!missing.length, 'every field the other cars have' + (missing.length ? ', missing: ' + missing.join(', ') : ''));
for (const k of ['order', 'fireAngles', 'bank', 'header', 'cylGain']) len(k, N);
ok([...c.order].sort((p, q) => p - q).every((v, i) => v === i + 1), 'order names each cylinder once');
ok(c.fireAngles[0] === 0 && c.fireAngles.every((v, i) => !i || v > c.fireAngles[i - 1]) && c.fireAngles.at(-1) < 720, 'fireAngles rise from 0 and stay under 720');
ok(c.bank.every(b => b === 0 || b === 1) && c.bank.includes(0) && c.bank.includes(1), 'bank uses both 0 and 1 (the drawing and the exhaust model need two groups)');
ok(['flat', 'vee', 'inline'].includes(c.layout) && [1, 2, 4].includes(c.tips), 'layout and tips are values the drawing knows');
if (c.layout !== 'inline') ok(N % 2 === 0 && c.bank.every((b, i) => b === (i < N / 2 ? 0 : 1)), 'flat or vee: first half of the cylinders is bank 0');
const vol = Math.PI / 4 * c.bore ** 2 * c.stroke * N / 1e9; ok(Math.abs(vol / c.displacement - 1) < 0.01, `bore × stroke × cylinders = ${(vol * 1e6).toFixed(0)} cm³, displacement says ${(c.displacement * 1e6).toFixed(0)}`);
const R = c.torqueRpm, T = c.torqueNm; ok(R.length === T.length && R.every((v, i) => !i || v > R[i - 1]) && R.at(-1) >= c.redline, 'torque curve: matching lengths, rising rpm, reaches the redline');
const at = n => { let j = 0; while (j < R.length - 2 && n > R[j + 1]) j++; return T[j] + (T[j + 1] - T[j]) * (n - R[j]) / (R[j + 1] - R[j]); };
let pk = 0, pn = 0; for (let n = 500; n <= c.redline; n += 50) { const p = at(n) * n / 7023.5; if (p > pk) { pk = p; pn = n; } } const ch = +(/(\d+)\s*ch/.exec(c.sub) || [])[1];
ok(ch && Math.abs(pk / ch - 1) < 0.03, `peak power from the curve: ${pk.toFixed(0)} ch at ${pn}, sub says ${ch} ch`);
ok(c.redline <= 9500, 'redline within the 9600 rpm torque table'); ok(c.tachMax > c.redline && c.idle > 400 && c.idle < 1300, 'tachometer and idle are plausible');
ok(c.gears.every((g, i) => !i || g < c.gears[i - 1]), 'gears get longer'); len('meshTeeth', c.gears.length);
for (const k of ['collector', 'muffler', 'tail', 'valveLoss', 'valveCut', 'valveGain']) len(k, 2); len('intake', 3); len('friction', 3);
ok(c.valveLoss.every(v => v > 0 && v < 0.95), 'valveLoss below 0.95 (above, the exhaust can ring without end)');
ok(c.voices.length >= 3 && c.voices.every(v => v.length === 4 && v[0] >= 40 && v[0] <= 10000 && v[1] > 0 && v[2] >= -1 && v[3] >= -1), 'voices: [Hz, Q, closed gain, open gain], gains from -1 up');
if (c.bankMix) ok(c.bankMix > 0 && c.bankMix <= 0.6, 'bankMix at most 0.6 (above, it sounds like a diesel when driving)');
if (c.idleRough) ok(c.idleRough.cyl?.length === N && c.idleRough.cycle >= 0 && c.idleRough.cycle <= 0.3 && c.idleRough.cyl.every(v => Math.abs(v) <= 0.25), 'idleRough: one value per cylinder, within ±0.25');
console.log(bad ? `\n${bad} problem(s)` : '\nStructure is sound'); process.exit(bad ? 1 : 0);
