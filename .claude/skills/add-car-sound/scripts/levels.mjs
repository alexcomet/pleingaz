// How a car sits among the others: loudness, brightness and lumpiness at comparable moments, valve closed and open.
// Usage: node levels.mjs [car id]
import { args, loadApp, findRepo, render, envelope, crest, rms, db, BANDS } from './lib.mjs';
const a = args(), { CARS, engineCore } = loadApp(a.repo || findRepo());
const at = [['idle', 0, 0, 0], ['35 %, light', 0.35, 0.3, 0], ['60 %, full, closed', 0.6, 1, 0], ['60 %, full, open', 0.6, 1, 1], ['95 %, full, open', 0.95, 1, 1]];
console.log('level dB / spectral centre Hz / crest dB, at a share of the redline\n' + 'car'.padEnd(12) + at.map(m => m[0].padStart(21)).join(''));
for (const id in CARS) { const c = CARS[id]; console.log((id === a._[0] ? '> ' + id : id).padEnd(12) + at.map(([, r, throttle, valve]) => { const y = render(engineCore, c, { rpm: r ? c.redline * r : c.idle, throttle, valve, render: 0.8 }, 2), e = envelope(y).map(v => 10 ** (v / 10)), w = e.reduce((p, v) => p + v, 0);
  return `${db(rms(y)).toFixed(1)} / ${Math.round(2 ** (e.reduce((p, v, i) => p + v * Math.log2(BANDS[i]), 0) / w))} / ${crest(y).toFixed(1)}`.padStart(21); }).join('')); }
console.log('\nA new car more than about 4 dB away from every similar one needs exhaustLevel or voices adjusted, unless the real car is like that.');
