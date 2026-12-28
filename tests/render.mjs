// Rendu hors ligne du moteur extrait de index.html, puis mesures.
// Usage : node tests/render.mjs [dossier-wav]   (sections en parallèle, puis coût CPU et mémoire seul)
import fs from 'node:fs';
import os from 'node:os';
import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const js = html.slice(html.indexOf("<script>") + 8, html.lastIndexOf('</script>'));
const cut = (a, b) => js.slice(js.indexOf(a), js.indexOf(b));
const src = cut('const CARS', '/* ===================================================================\n   engineCore') + cut('function engineCore', '/* Processeur');
const { CARS, engineCore } = vm.runInThisContext('(()=>{' + src + ';return{CARS,engineCore}})()');
const args = process.argv.slice(2), car = CARS.c997, only = (args.find(a => a.startsWith('--')) || '').slice(2), wav = args.find(a => !a.startsWith('--'));
let bad = 0;
const ok = (c, m) => { console.log((c ? 'OK     ' : 'ÉCHEC  ') + m); if (!c) bad++; };
function sim(SR, opt = {}, conf = car) {
  const e = engineCore(SR, conf); Object.assign(e.set, { phone: 0 }, opt); const L = new Float32Array(128), R = new Float32Array(128);
  return { e, T: e.tele, run(sec, foot = 0, cb) { const n = Math.round(sec * SR / 128), o = new Float32Array(n * 128);
    for (let i = 0; i < n; i++) { e.ctl[0] = typeof foot === 'function' ? foot(i * 128 / SR) : foot; e.process(L, R, 128); for (let k = 0; k < 128; k++) o[i * 128 + k] = (L[k] + R[k]) / 2; cb && cb(i * 128 / SR, e.tele, L); } return o; } };
}
function fft(x) { const n = x.length, re = Float64Array.from(x), im = new Float64Array(n);
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) [re[i], re[j]] = [re[j], re[i]]; }
  for (let l = 2; l <= n; l <<= 1) for (let k = 0; k < l / 2; k++) { const a = -2 * Math.PI * k / l, c = Math.cos(a), s = Math.sin(a);
    for (let i = k; i < n; i += l) { const j = i + l / 2, tr = re[j] * c - im[j] * s, ti = re[j] * s + im[j] * c; re[j] = re[i] - tr; im[j] = im[i] - ti; re[i] += tr; im[i] += ti; } }
  return re.slice(0, n / 2).map((r, i) => Math.hypot(r, im[i])); }
const spec = (x, SR, n = 65536) => fft(x.slice(-n).map((v, i) => v * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n))));
const rms = x => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length), db = x => 20 * Math.log10(x);
const save = (name, x, SR) => { if (!wav) return; const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF'); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40); x.forEach((v, i) => b.writeInt16LE(Math.round(v * 32767), 44 + i * 2)); fs.writeFileSync(wav + '/' + name + '.wav', b); };
const centroid = (m, SR, n = 65536) => { let a = 0, b = 0; for (let i = 5; i < m.length; i++) { const p = m[i] ** 2; a += p * i * SR / n; b += p; } return a / b; };
const started = (SR, o, c) => { const s = sim(SR, o, c); s.e.start(); s.run(3); return s; };

const sections = {
freq() {
console.log('— Fréquence d’allumage (échappement + admission, régime imposé)');
for (const rpm of [3000, 5000, 7300 - 1]) for (const phone of [0, 1]) { const SR = 48000, s = started(SR, { phone }); s.e.set.hold = rpm; s.e.set.raw = 1; const x = s.run(3), m = spec(x, SR), h = SR / 65536;
  // la fréquence d'allumage = pas entre harmoniques entières ; on cherche la raie la plus proche et on compare aux demi-ordres
  const at = f => { let b = 0, bi = 0; for (let i = Math.round(f * .97 / h); i <= f * 1.03 / h; i++) if (m[i] > b) { b = m[i]; bi = i; } return [b, bi * h]; };
  const f = rpm / 20, [a, fr] = at(f); const o = [.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8].map(k => k + '×:' + db(at(f * k)[0] / a).toFixed(0)).join(' ');
  let pk = 0, pf = 0; for (let i = Math.round(20 / h); i < m.length; i++) if (m[i] > pk) { pk = m[i]; pf = i * h; }
  ok(Math.abs(fr - f) < 1.5, `${rpm} tr/min, téléphone=${phone} : raie ${fr.toFixed(1)} Hz (attendu ${f.toFixed(1)}), plus forte raie ${pf.toFixed(1)} Hz | dB ${o}`);
  ok(at(f)[0] > at(f / 2)[0], '  allumage au-dessus du demi-ordre'); }
},
ralenti() {
console.log('— Démarrage, ralenti, arrêt');
{ const s = sim(48000); s.e.start(); let t2 = -1, mx = 0; const x = s.run(4, 0, (t, T) => { if (t2 < 0 && T[5] === 2) t2 = t; mx = Math.max(mx, T[1]); }); save('demarrage', x, 48000);
  let lo = 1e9, hi = 0, sum = 0, c = 0; const xi = s.run(12, 0, (t, T) => { lo = Math.min(lo, T[1]); hi = Math.max(hi, T[1]); sum += T[1]; c++; }); save('ralenti', xi.slice(0, 48000 * 5), 48000);
  ok(t2 > 0.5 && t2 < 2, `lancé en ${t2.toFixed(2)} s, pointe ${mx | 0} tr/min`); ok(Math.abs(sum / c - 740) < 25 && lo > 600 && hi < 900, `ralenti moyen ${(sum / c).toFixed(0)}, de ${lo | 0} à ${hi | 0}, niveau ${db(rms(xi)).toFixed(1)} dBFS`);
  s.e.stop(); let ts = 0; const q = s.run(4, 0, (t, T) => { if (T[1] > 0) ts = t; }); ok(ts < 2 && rms(q.slice(-48000)) < 1e-4, `arrêté en ${ts.toFixed(2)} s, puis silence`); }
{ const s = sim(48000, { cold: 1 }); s.e.start(); const m = []; for (const d of [3, 2, 90]) { s.run(d); let a = 0, c = 0; s.run(1, 0, (t, T) => { a += T[1]; c++; }); m.push(a / c); }
  ok(m[0] > 930 && m[0] < 1150 && m[1] < m[0] && Math.abs(m[2] - 740) < 30, `à froid : ${m.map(v => v.toFixed(0)).join(' puis ')} tr/min après 4, 7 et 98 s`);
  const q = sim(48000, { cold: 1 }); q.e.start(); q.run(3); q.e.gear(1); q.run(2); ok(q.T[13] < 0.5, `à froid, 1re engagée sans gaz : ${q.T[13].toFixed(1)} km/h`); }
},
neutre() {
console.log('— Point mort : ouverture de papillon fixe');
let prev = 0; for (const th of [.1, .15, .2, .4]) { const s = started(48000); s.e.set.raw = th; s.run(8); let lo = 1e9, hi = 0, a = 0, c = 0, lim = 0; s.run(3, 0, (t, T) => { lo = Math.min(lo, T[1]); hi = Math.max(hi, T[1]); a += T[1]; c++; lim |= T[7]; }); a /= c;
  ok(!lim && a > prev + 200 && a < 7200 && hi - lo < 160, `${th * 100} % : ${a.toFixed(0)} tr/min (de ${lo | 0} à ${hi | 0})`); prev = a; }
},
charge() {
console.log('— Charge à 3000 tr/min');
{ const r = [.1, 1].map(v => { const s = started(48000); s.e.set.hold = 3000; s.e.set.raw = v; const x = s.run(4).slice(-131072); save('3000tr_' + v * 100 + 'pc', x, 48000); return [db(rms(x)), centroid(spec(x, 48000), 48000), s.T[4]]; });
  ok(r[1][0] - r[0][0] > 6 && r[1][1] > r[0][1] * 1.15, `10 % : ${r[0][0].toFixed(1)} dB, centroïde ${r[0][1].toFixed(0)} Hz, remplissage ${r[0][2].toFixed(0)} % ; 100 % : ${r[1][0].toFixed(1)} dB, ${r[1][1].toFixed(0)} Hz, ${r[1][2].toFixed(0)} %`); }
},
couple() {
console.log('— Couple moyen à pleine charge');
for (const [n, t] of [[4600, 400], [6600, 378]]) { const s = started(48000); s.e.set.hold = n; s.e.set.raw = 1; s.run(4); let a = 0, c = 0; s.run(2, 0, (_, T) => { a += T[10]; c++; }); a /= c; ok(Math.abs(a - t) < t * .04, `${n} tr/min : ${a.toFixed(0)} Nm (attendu ${t}), ${(a * n * Math.PI / 30 / 735.5).toFixed(0)} ch`); }
},
balayage() {
console.log('— Balayages : NaN, saturation, clics');
for (const SR of [44100, 48000]) for (const phone of [0, 1]) { const s = started(SR, { phone, pops: 0 }); let up = 0, top = 0;
  const x = s.run(16, t => t < 4 ? t / 4 : t < 8 ? (8 - t) / 4 : t < 10 ? 1 : t < 12 ? 0 : (t * 3 % 1) < .5 ? .9 : 0, (t, T) => { top = Math.max(top, T[1]); }); if (!phone && SR === 48000) save('balayage', x, SR);
  let pk = 0, nan = 0, j = 0, clip = 0; const d2 = []; for (let i = 2; i < x.length; i++) { const v = x[i]; if (!(Math.abs(v) <= 1)) nan++; pk = Math.max(pk, Math.abs(v)); if (Math.abs(v) >= .955) clip++; const q = Math.abs(v - 2 * x[i - 1] + x[i - 2]); d2.push(q); if (q > j) j = q; }
  // clic = courbure isolée, très au-dessus de l'environnement (fenêtre ±5 ms hors ±0,3 ms)
  let clicks = 0, worst = 0; const near = SR * .0003 | 0, far = SR * .005 | 0; for (let i = far; i < d2.length - far; i++) if (d2[i] > .05) { let m = 1e-4; for (let k = near; k < far; k++) m = Math.max(m, d2[i - k], d2[i + k]); if (d2[i] / m > worst) worst = d2[i] / m; if (d2[i] > 4 * m) clicks++; }
  ok(!nan && !clip && !clicks, `${SR} Hz téléphone=${phone} : NaN ${nan}, crête ${pk.toFixed(3)}, écrêtés ${clip}, clics ${clicks} (pire ratio ${worst.toFixed(1)}), régime max ${top | 0}`); }
},
reponse() {
console.log('— Réponse');
{ const s = started(48000); let t1 = 0; s.run(2, 1, (t, T) => { if (!t1 && T[1] > 7000) t1 = t; }); let z = 0, th = 0; const cuts = []; let last = 0; s.run(4, 0, (t, T) => { if (!z && T[2] <= 0) z = t; if (T[1] > 1000) th = t; cuts.push(T[1]); });
  ok(z >= .08 && z <= .12, `pied à 0 en ${(z * 1000).toFixed(0)} ms`); console.log(`       740→7000 en ${t1.toFixed(2)} s, retour sous 1000 en ${th.toFixed(2)} s, minimum ensuite ${Math.min(...cuts) | 0} tr/min`); ok(Math.min(...cuts) > 500, 'ne cale pas au lâcher de gaz'); }
{ const s = started(48000); let a = 0, b = 0; s.run(.3, t => 1, (t, T) => { if (!a && T[3] > 50) a = t; }); ok(a > .05 && a < .1, `papillon à 50 % en ${(a * 1000).toFixed(0)} ms (échelon)`); }
},
niveaux() {
console.log('— Niveaux'); for (const [n, th] of [[1500, .1], [3000, .3], [5000, 1], [7200, 1], [6000, 0]]) { const o = [0, 1].map(phone => { const s = started(48000, { phone }); s.e.set.hold = n; s.e.set.raw = th; const x = s.run(2).slice(-65536); return db(rms(x)).toFixed(1) + ' dB/' + centroid(spec(x, 48000), 48000).toFixed(0) + ' Hz'; }); console.log(`       ${n} tr/min à ${th * 100} % : casque ${o[0]}, téléphone ${o[1]}`); }
},
cout() {
console.log('— Coût et mémoire');
for (const id of ['c997', 'megane']) { const s = started(48000, { phone: 1 }, CARS[id]); s.run(5, .5); const L = new Float32Array(128), R = new Float32Array(128); const p = s.e.process; let k = 0; const go = n => { for (let i = 0; i < n; i++, k++) { s.e.ctl[0] = (k % 400) / 400; p(L, R, 128); } };
  // le compilateur JS alloue pendant sa phase de chauffe : on mesure des fenêtres successives, la dernière fait foi
  const win = []; let el = 0; for (let w = 0; w < 6; w++) { globalThis.gc?.(); const h = process.memoryUsage().heapUsed, t = performance.now(); go(7500); el = performance.now() - t; win.push((process.memoryUsage().heapUsed - h) / 7500); }
  console.log(`       20 s de son en ${(el / 1000).toFixed(2)} s (${(el / 200).toFixed(1)} % d'un cœur de ce PC)`); ok(win[5] < 16, `${id} : octets alloués par bloc, fenêtres de 20 s : ${win.map(x => x.toFixed(1)).join(' ; ')}`); }
},
vitesses() {
console.log('— Vitesse à 7300 tr/min, embrayage collé');
{ const want = [67, 114, 164, 206, 244, 300]; const v = car.gears.map(g => 7300 * Math.PI / 30 / g / car.final * car.wheelR * 3.6); ok(v.every((x, i) => Math.abs(x - want[i]) < want[i] * .015), 'théorie : ' + v.map(x => x.toFixed(0)).join(' / ') + ' km/h');
  const s = started(48000); s.e.gear(1); s.run(.5); const got = []; for (let g = 1; g <= 4; g++) { let r = 0; for (let i = 0; i < 1200 && !r; i++) { s.run(.02, 1); if (s.T[1] > 7280) r = s.T[13]; } got.push(r); if (g < 4) { s.e.gear(g + 1); s.run(.6, 1); } }
  ok(got.every((x, i) => Math.abs(x - want[i]) < want[i] * .07), 'mesuré en pleine accélération (glissement des pneus compris), 1re à 4e : ' + got.map(x => x.toFixed(0)).join(' / ')); }
},
zerocent() {
console.log('— 0-100 km/h, pied au plancher, passage de rapport compris');
{ const s = started(48000); s.e.gear(1); s.run(.6); let t100 = 0, t200 = 0, g = 1, bad = 0; const lig = []; const x = s.run(24, t => { const T = s.T; if (T[1] > 7150 && T[12] === g && !(T[15] & 1) && g < 6) s.e.gear(++g); return 1; }, (t, T) => { if (!t100 && T[13] >= 100) t100 = t; if (!t200 && T[13] >= 200) t200 = t; if (!Number.isFinite(T[13])) bad++; if (lig.length < 14 && t >= lig.length * .5) lig.push(`${T[13].toFixed(0)}@${T[1].toFixed(0)}`); }); save('0-200', x, 48000);
  ok(Math.abs(t100 - 4.8) < .25 && !bad, `0-100 en ${t100.toFixed(2)} s (visé 4,8), 0-200 en ${t200.toFixed(1)} s`); console.log('       km/h@tr/min toutes les 0,5 s : ' + lig.join(' '));
  let d = 0, t0 = 0; const v0 = s.T[13]; s.run(12, () => { s.e.ctl[2] = 1; return 0; }, (t, T) => { d += T[13] / 3.6 * 128 / 48000; if (T[13] > 0) t0 = t; }); ok(s.T[13] === 0 && s.T[5] === 2 && s.T[1] > 600, `freinage ${v0.toFixed(0)}→0 en ${t0.toFixed(1)} s et ${d.toFixed(0)} m ; moteur toujours lancé (${s.T[1].toFixed(0)} tr/min)`); }
},
boite() {
console.log('— Passages, embrayage');
{ const s = started(48000); s.e.gear(1); s.run(1); ok(s.T[13] < .5 && s.T[1] > 650, `1re, pied levé : ${s.T[13].toFixed(1)} km/h, ${s.T[1].toFixed(0)} tr/min, ne cale pas`);
  s.run(4, .3); ok(s.T[13] > 8, `départ à 30 % de pied : ${s.T[13].toFixed(0)} km/h après 4 s, ${s.T[1].toFixed(0)} tr/min`);
  s.run(2.5, 1); s.e.gear(2); s.run(.05, 1); let mt = 0; s.run(.1, 1, (t, T) => mt = Math.max(mt, T[3])); s.run(.8, 1); ok(s.T[12] === 2 && s.T[3] > 90, `1→2 : papillon refermé pendant le passage puis ${s.T[3].toFixed(0)} %`);
  s.e.gear(3); s.run(1.5, 1); s.e.gear(4); s.run(1.5, .5); const n4 = s.T[1]; s.e.gear(3); let th = 0; s.run(.36, 0, (t, T) => th = Math.max(th, T[3])); const n3 = s.T[1]; ok(th > 15 && n3 > n4 * 1.1, `4→3 pied levé : coup de gaz automatique à ${th.toFixed(0)} %, ${n4.toFixed(0)} → ${n3.toFixed(0)} tr/min`);
  s.run(1, 0); const g0 = s.T[12]; s.e.gear(1); s.run(.02, 0); ok(s.T[12] === g0 && (s.T[15] & 4), 'rapport en surrégime refusé'); s.run(1);
  s.e.ctl[3] = 1; const nl = s.T[1]; s.run(1.5, .8); ok(s.T[1] > 5000 && s.T[1] > nl * 1.3, `débrayé, pied à 80 % : moteur libre à ${s.T[1].toFixed(0)} tr/min`); s.e.ctl[3] = 0; let mx = 0; s.run(1, .5, (t, T) => { mx = Math.max(mx, T[1]); }); const f = s.T[13] / 3.6 / car.wheelR * car.gears[g0 - 1] * car.final * 30 / Math.PI; ok(Math.abs(s.T[1] - f) < f * .05, `réembrayé : régime lié aux roues (${s.T[1].toFixed(0)} pour ${f.toFixed(0)})`);
  for (let i = 0; i < 60; i++) { s.e.gear(i * 7 % 7); s.run(.07, i % 3 / 2); } s.run(2); ok(Number.isFinite(s.T[1]) && Number.isFinite(s.T[13]), 'soixante passages en rafale : pas de NaN'); }
},
regulateur() {
const only = process.env.CAR; console.log('— Régulateur de vitesse' + (only ? ', ' + only : ''));
const at = (s, k, c = car) => { for (let i = 0; i < 1500 && s.T[13] < k; i++) { if (s.T[1] > Math.min(5500, c.redline * .9) && !(s.T[15] & 1)) s.e.gear(s.T[12] + 1); s.run(.02, .8); } };
for (const id of only ? [only] : []) for (let [g, v] of [[2, 50], [4, 90], [6, 130]]) { const c = CARS[id], s = started(48000, {}, c); g = Math.min(g, c.gears.length); s.e.gear(1); s.run(.6); at(s, v, c); s.e.gear(g); s.run(.7, .2); s.e.msg({ t: 'set', k: 'cruise', v });
  s.run(6); let lo = 1e9, hi = 0, a = 1e9, b = 0; s.run(2, 0, (t, T) => { lo = Math.min(lo, T[13]); hi = Math.max(hi, T[13]); a = Math.min(a, T[3]); b = Math.max(b, T[3]); }); ok(lo > v - .7 && hi < v + .7 && b - a < 6, `${id} ${g}e à ${v} : ${lo.toFixed(2)}–${hi.toFixed(2)} km/h, papillon ${a.toFixed(1)}–${b.toFixed(1)} %`); 
  s.e.msg({ t: 'set', k: 'cruise', v: v + 20 }); let mx = 0; s.run(11, 0, (t, T) => mx = Math.max(mx, T[13])); ok(Math.abs(s.T[13] - v - 20) < 1 && mx < v + 22.5, `  +20 : ${s.T[13].toFixed(1)}, au plus ${mx.toFixed(1)}`); }
if (!only) { const s = started(48000); s.e.gear(1); s.run(.6); at(s, 90); s.e.gear(4); s.run(.7); s.e.set.cruise = 90; s.run(4); s.e.ctl[2] = .3; s.run(.5); s.e.ctl[2] = 0; const k = s.T[13]; s.run(4); ok(s.e.set.cruise === 0 && s.T[13] < k - 2 && s.T[3] < 1, `frein : coupé, ${k.toFixed(0)} → ${s.T[13].toFixed(0)} km/h sans gaz`);
  s.e.set.cruise = 90; s.run(12); const r = s.T[13]; s.run(2, .9); const h = s.T[13]; s.run(16); ok(Math.abs(r - 90) < 1 && h > 100 && Math.abs(s.T[13] - 90) < 1, `reprise à ${r.toFixed(0)}, pied au-dessus ${h.toFixed(0)}, retour ${s.T[13].toFixed(0)}`);
  s.e.gear(5); s.run(6); ok(Math.abs(s.T[13] - 90) < 1 && s.T[12] === 5, `passage en 5e, régulateur actif : ${s.T[13].toFixed(1)}`); s.e.ctl[3] = 1; let m = 0; s.run(1.5, 0, (t, T) => { if (t > .4) m = Math.max(m, T[1]); }); s.e.ctl[3] = 0; ok(m < 2500, `débrayé : pas d'emballement (${m.toFixed(0)} tr/min)`); }
if (!only) { const s = started(48000); s.e.gear(1); s.run(.6); s.e.set.cruise = 130; let m = 0, l = 0; s.run(9, 0, (t, T) => { m = Math.max(m, T[1]); l += T[7]; }); ok(!l && m < car.redline, `consigne hors de portée en 1re, depuis l'arrêt : ${s.T[13].toFixed(0)} km/h, ${m.toFixed(0)} tr/min, sans rupteur`); }
},
clapets() {
console.log('— Clapets d’échappement (bande 224-355 Hz : la signature mesurée sur une vraie 997.1)');
const band = (x, a, b) => { const m = spec(x, 48000); let p = 0; for (let i = Math.round(a * 65536 / 48000); i < b * 65536 / 48000; i++) p += m[i] ** 2; return 10 * Math.log10(p); };
for (const [n, th] of [[0, 0], [2500, .3], [4000, .5], [6500, 1]]) { const [f, o] = [0, 1].map(valve => { const s = started(48000, { valve, dry: 1 }); if (n) { s.e.set.hold = n; s.e.set.raw = th; } const x = s.run(2.5).slice(-65536); return [db(rms(x)), band(x, 224, 355)]; }); ok(o[0] - f[0] > 1, `${n || 'ralenti'} à ${th * 100} % : ouverts ${(o[0] - f[0]).toFixed(1)} dB au total, ${(o[1] - f[1]).toFixed(1)} dB dans la bande`); }
{ const s = started(48000, { valve: 2 }); s.run(1); const a = s.T[14]; s.run(1, 1); const b = s.T[14]; s.run(3, 0); ok(a < 5 && b > 95 && s.T[14] < 5, `auto : ralenti ${a.toFixed(0)} %, plein gaz ${b.toFixed(0)} %, retour ${s.T[14].toFixed(0)} %`); }
for (const valve of [0, 1]) { const s = started(48000, { valve, pops: .2 }); const x = s.run(8, t => t % 2 < .5 ? .6 : 0); save(valve ? 'clapets-ouverts' : 'clapets-fermes', x, 48000); }
},
ecoutes() {
console.log('— Trois écoutes, à 130 km/h en 4e puis à 7000 tr/min');
const r = [0, 1, 2].map(view => { const s = started(48000, { view, dry: 1 }); s.e.gear(1); s.run(.5); let g = 1; for (let i = 0; i < 700 && s.T[13] < 130; i++) { if (s.T[1] > 7000 && !(s.T[15] & 1)) s.e.gear(++g); s.run(.02, 1); } s.e.gear(4); s.run(.6, .3); const x = s.run(2, .3).slice(-65536); save('route-' + ['arriere', 'habitacle', 'moteur'][view], x, 48000); return [db(rms(x)), centroid(spec(x, 48000), 48000)]; });
ok(r[1][1] < r[0][1] * .85 && r[2][1] > r[1][1], ['arrière', 'habitacle', 'compartiment'].map((n, i) => `${n} ${r[i][0].toFixed(1)} dB/${r[i][1].toFixed(0)} Hz`).join(', '));
for (const view of [0, 1, 2]) { let pk = 0, nan = 0; const s = started(48000, { view, valve: 1 }); s.e.gear(1); let g = 1; s.run(14, () => { if (s.T[1] > 7200 && !(s.T[15] & 1) && g < 5) s.e.gear(++g); return 1; }, (t, T, L) => { for (const v of L) { if (!(Math.abs(v) <= 1)) nan++; pk = Math.max(pk, Math.abs(v)); } }); ok(!nan && pk < .955, `accélération, écoute ${view} : crête ${pk.toFixed(2)}, NaN ${nan}`); }
},
vehicules() {
console.log('— Les sept autres véhicules');
const held = (SR, n, c) => { const s = started(SR, {}, c); s.e.set.hold = n; s.e.set.raw = 1; return s; };
const V = { s2000: [850, 208, 7500, 6.7], mustang: [700, 542, 4250, 5.2], supra: [680, 440, 4800, 5.65], megane: [800, 240, 2000, 11.1], m3e92: [780, 400, 3900, 4.8], golf4tdi: [830, 310, 1900, 9.6], a3tdi: [900, 210, 1900, 12.4] };
for (const id in V) if (!process.env.CAR || process.env.CAR === id) { const c = CARS[id], [idle, nm, nr, t0] = V[id], SR = 48000; console.log('  ' + c.name);
  { const s = started(SR, {}, c); let a = 0, n = 0, lo = 1e9, hi = 0; s.run(5, 0, (t, T) => { a += T[1]; n++; lo = Math.min(lo, T[1]); hi = Math.max(hi, T[1]); }); a /= n; ok(Math.abs(a - idle) < 45 && hi - lo < 160, `ralenti ${a.toFixed(0)} (de ${lo | 0} à ${hi | 0})`); }
  { const rpm = 4000, s = held(SR, rpm, c), m = spec(s.run(3), SR), h = SR / 65536, f = rpm * c.cyl / 120; let b = 0, bi = 0; for (let i = Math.round(f * .97 / h); i <= f * 1.03 / h; i++) if (m[i] > b) { b = m[i]; bi = i; } ok(Math.abs(bi * h - f) < 1.5, `allumage ${(bi * h).toFixed(1)} Hz à 4000 (attendu ${f.toFixed(1)})`); }
  { let pv = 0; const o = []; for (const th of [.1, .2, .4]) { const s = started(24000, { raw: th }, c); s.run(7); let a = 0, n = 0, lim = 0, lo = 1e9, hi = 0; s.run(2, 0, (t, T) => { a += T[1]; n++; lim |= T[7]; lo = Math.min(lo, T[1]); hi = Math.max(hi, T[1]); }); a /= n; o.push([a, lim || a < pv + 200 || hi - lo > 200]); pv = a; } ok(!o.some(x => x[1]), 'papillon 10/20/40 % au point mort : ' + o.map(x => x[0].toFixed(0)).join(' / ') + ' tr/min, stables'); }
  { const s = held(24000, nr, c); s.run(3); let a = 0, n = 0; s.run(1.5, 0, (_, T) => { a += T[10]; n++; }); a /= n; ok(Math.abs(a - nm) < nm * .05, `couple ${a.toFixed(0)} Nm à ${nr} (attendu ${nm})`); }
  { const s = started(SR, { valve: 1 }, c); s.e.gear(1); s.run(.6); let t100 = 0, g = 1, nan = 0, pk = 0, v = 0; const lim = c.redline - 150; const x = s.run(14, () => { const T = s.T; if (T[1] > lim && T[12] === g && !(T[15] & 1) && g < c.gears.length) s.e.gear(++g); return 1; }, (t, T, L) => { if (!t100 && T[13] >= 100) t100 = t; for (const q of L) { if (!(Math.abs(q) <= 1)) nan++; pk = Math.max(pk, Math.abs(q)); } v = T[13]; }); save('route-' + id, x, SR); ok(!nan && pk < .955 && Math.abs(t100 - t0) < .35, `0-100 en ${t100.toFixed(2)} s, ${v.toFixed(0)} km/h après 14 s, crête ${pk.toFixed(2)}, NaN ${nan}`); }
  { const s = started(SR, { pops: 0 }, c), x = s.run(9, t => t < 3 ? t / 3 : t < 5 ? 1 : t < 6 ? 0 : (t * 3 % 1) < .5 ? .9 : 0); save('balayage-' + id, x, SR); const d = new Float32Array(x.length); for (let i = 2; i < x.length; i++) d[i] = Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]); let k = 0; const far = 240, near = 14; for (let i = far; i < d.length - far; i++) if (d[i] > .05) { let m = 1e-4; for (let q = near; q < far; q++) m = Math.max(m, d[i - q], d[i + q]); if (d[i] > 4 * m) k++; } ok(!k && x.every(Number.isFinite), `balayage et coups de gaz : clics ${k}`); }
  if (id === 'mustang') { const s = started(SR, { dry: 1 }, c); s.e.set.hold = idle; s.run(2); const m = spec(s.run(4), SR), f = idle / 120 * 65536 / SR, at = k => { let p = 0; for (let i = Math.round(k * f) - 3; i <= Math.round(k * f) + 3; i++) p += m[i] ** 2; return p; }; let o = 0; for (let k = 3; k < 23; k += 2) o += at(k);
    const d = 10 * Math.log10(o / at(c.cyl)); ok(d > -18 && d < -4, `ralenti irrégulier : ordres impairs du cycle à ${d.toFixed(1)} dB de l'allumage`); }
  if (c.turbo) { const p = [1500, 3500].map(n => { const s = held(24000, n, c); s.run(4); return s.T[16]; }); ok(p[1] > p[0] + 30, `pression collecteur ${p.map(x => x.toFixed(0)).join(' puis ')} kPa à 1500 et 3500`); const s = started(24000, {}, c); s.e.gear(3); ok(s.T[17] < 40, `turbine au ralenti ${s.T[17].toFixed(0)} %`); }
  { const s = started(SR, { phone: 1 }, c), L = new Float32Array(128), R = new Float32Array(128); s.run(3, .5); const t = performance.now(); for (let i = 0; i < 1875; i++) s.e.process(L, R, 128); console.log(`       coût ${((performance.now() - t) / 50).toFixed(1)} % d'un cœur (indicatif)`); }
} },
diesel() {
console.log('— Diesel : claquement, dosage, régulation du régime maxi');
const c = CARS.megane, SR = 48000;
{ const s = started(SR, { view: 2, dry: 1 }, c); s.run(5); const x = s.run(3); let lp = 0, e = 0; const y = new Float32Array(65536), o = x.slice(-65536 * 2); for (let i = 0; i < o.length; i++) { lp += (o[i] - lp) * .2; e += (Math.abs(o[i] - lp) - e) * .02; if (i % 2) y[i >> 1] = e; }
  const m = spec(y, SR / 2), h = SR / 2 / 65536; let b = 0, f = 0; for (let i = Math.round(9 / h); i < 100 / h; i++) if (m[i] > b) { b = m[i]; f = i * h; } ok(Math.abs(f - 26.7) < 1.5, `ralenti : aigus modulés à ${f.toFixed(1)} Hz, la fréquence d'allumage (26,6 à 26,8 sur les vidéos)`); save('ralenti-megane', x, SR); }
{ const s = started(SR, { raw: 1 }, c); s.run(3); let lo = 1e9, hi = 0, l = 0; s.run(2, 0, (t, T) => { lo = Math.min(lo, T[1]); hi = Math.max(hi, T[1]); l |= T[7]; }); ok(!l && hi < 4950 && hi - lo < 60, `plein gaz au point mort : ${lo.toFixed(0)}–${hi.toFixed(0)} tr/min, coupure progressive, sans rupteur`); }
{ const s = started(SR, {}, c); s.e.set.hold = 1300; s.e.set.raw = .2; s.run(3); s.e.set.raw = 1; s.run(.25); const a = s.T[3]; s.run(3); const b = s.T[3]; ok(b > a + 5, `reprise à 1300 : dose limitée par l'air, ${a.toFixed(0)} puis ${b.toFixed(0)} % une fois le turbo lancé`); s.e.set.hold = 3000; s.e.set.raw = 0; s.run(1); ok(s.T[3] === 0 && s.T[9] === 1, 'pied levé : injection coupée'); }
},
conso() {
console.log('— Consommation d’essence');
for (const id in CARS) if (!process.env.CAR || process.env.CAR === id) { const c = CARS[id], s = started(24000, {}, c); s.run(3); let a = 0, n = 0; s.run(2, 0, (t, T) => { a += T[19]; n++; }); const idle = a / n;
  /* allure stabilisée sur le dernier rapport : montée en régime, puis régulateur de vitesse */
  const top = c.gears.length; s.e.gear(1); s.run(.5); let g = 1; for (let i = 0; i < 1500 && s.T[13] < 128; i++) { if (s.T[1] > c.redline * .93 && !(s.T[15] & 1) && g < top) s.e.gear(++g); s.run(.02, 1); } const full = s.T[19]; s.e.gear(top); s.run(.6, .3);
  let I = .25; const hold = (kmh, sec) => { let l = 0, d = 0, v = 0; for (let i = 0; i < 900 && s.T[13] > kmh + 1; i++) s.run(.02, 0);
    s.run(sec, t => { const e = kmh - s.T[13]; if (Math.abs(e) < 4) I = Math.min(1, Math.max(0, I + e * 1.5e-4)); return Math.min(1, Math.max(0, I + e * .08)); }, (t, T) => { if (t > sec - 4) { v ||= T[13]; l += T[19]; d += T[13]; } }); return [l / d * 100, s.T[13], Math.abs(s.T[13] - v)]; };
  const h = hold(130, 20), m = hold(90, 20); let cut = 1e9; s.run(2, 0, (t, T) => cut = T[19]);
  ok(idle > (c.diesel ? .3 : .5) && idle < 3 && cut < .05, `${id} : ralenti ${idle.toFixed(1)} L/h, pied levé en prise ${cut.toFixed(2)} L/h, plein gaz ${full.toFixed(0)} L/h`);
  ok(Math.abs(h[1] - 130) < 1 && Math.abs(m[1] - 90) < 1 && h[2] < .3 && m[2] < .3 && m[0] > 4 && m[0] < h[0] && h[0] < 14 && (id !== 'c997' || Math.abs(m[0] - 8.4) < .8), `${id} : ${m[0].toFixed(1)} L/100 km à 90, ${h[0].toFixed(1)} à 130 (vitesses tenues ${m[1].toFixed(0)} et ${h[1].toFixed(0)})`); }
},
couches() {
console.log('— Niveau de chaque couche, sans compression (dB)');
for (const [n, th] of [[740, 0], [1500, .1], [3000, .1], [3000, 1], [5500, 1], [7200, 1]]) console.log(`       ${n} à ${th * 100} % : ` + ['exhaustLevel', 'intakeLevel', 'mechLevel'].map(k => { const c = { ...car, exhaustLevel: 0, intakeLevel: 0, mechLevel: 0 }; c[k] = car[k]; const s = started(48000, { dry: 1 }, c); s.e.set.hold = n; s.e.set.raw = th; return k.replace('Level', '') + ' ' + db(rms(s.run(2).slice(-48000))).toFixed(1); }).join(', '));
}
};
const run = (job, flags = []) => new Promise(r => { const [name, CAR = ''] = job.split(':'), p = spawn(process.execPath, [...flags, fileURLToPath(import.meta.url), '--' + name, ...(wav ? [wav] : [])], { env: { ...process.env, CAR } }); let o = ''; p.stdout.on('data', d => o += d); p.stderr.on('data', d => o += d); p.on('close', c => { process.stdout.write(o); r(c); }); });
if (only) { for (const n of only.split(',')) sections[n](); process.exit(bad ? 1 : 0); }
else {
  const q = Object.keys(sections).filter(n => n !== 'cout' && n !== 'vehicules'); q.unshift('vehicules:s2000', 'vehicules:mustang', 'vehicules:supra', 'vehicules:megane', 'vehicules:m3e92', 'vehicules:golf4tdi', 'vehicules:a3tdi', ...Object.keys(CARS).map(id => 'regulateur:' + id)); let ko = 0; const t = performance.now();
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, os.cpus().length)) }, async () => { while (q.length) { const c = await run(q.shift()); if (c) ko++; } }));
  if (await run('cout', ['--expose-gc', '--max-semi-space-size=128', '--min-semi-space-size=128'])) ko++;
  console.log(`\n${ko ? ko + ' section(s) en échec' : 'Tout passe'} (${((performance.now() - t) / 1000).toFixed(0)} s)`); process.exit(ko ? 1 : 0);
}
