// Contrôle rapide d'un véhicule de CARS. Usage : node check.mjs [id ...]   (tous par défaut)
import fs from 'node:fs';
import vm from 'node:vm';
const html = fs.readFileSync(new URL('../../../../index.html', import.meta.url), 'utf8');
const js = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
const cut = (a, b) => js.slice(js.indexOf(a), js.indexOf(b));
const { CARS, engineCore } = vm.runInThisContext('(()=>{' + cut('const CARS', '/* ===================================================================\n   engineCore') + cut('function engineCore', '/* Processeur') + ';return{CARS,engineCore}})()');
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CARS);
const optional = new Set(['turbo', 'diesel', 'bankMix', 'coldIdle']);
const common = Object.keys(CARS.c997).filter(k => !optional.has(k));
let bad = 0;
for (const id of ids) {
  const c = CARS[id]; console.log('— ' + id + (c ? ' : ' + c.name : ''));
  const ok = (t, m) => { if (!t) { bad++; console.log('ÉCHEC  ' + m); } return t; };
  if (!ok(c, 'absent de CARS')) continue;
  const miss = common.filter(k => c[k] === undefined);
  if (!ok(!miss.length, 'champs manquants : ' + miss.join(', '))) continue;
  const N = c.cyl, num = (v, p) => { if (typeof v === 'number') ok(Number.isFinite(v), p + ' n’est pas un nombre fini'); else if (v && typeof v === 'object') for (const k in v) num(v[k], p + '.' + k); };
  num(c, id);
  for (const k of ['order', 'fireAngles', 'bank', 'header', 'cylGain']) ok(c[k].length === N, `${k} : ${c[k].length} valeurs pour ${N} cylindres`);
  ok([...c.order].sort((a, b) => a - b).every((v, i) => v === i + 1), 'order : chaque cylindre de 1 à N, une seule fois');
  ok(c.fireAngles.every((a, i) => a >= 0 && a < 720 && (!i || a > c.fireAngles[i - 1])), 'fireAngles : croissants, de 0 à moins de 720');
  const b1 = c.bank.filter(b => b === 1).length; ok(c.bank.every(b => b === 0 || b === 1) && Math.abs(N - 2 * b1) <= 1, 'bank : deux groupes 0 et 1 aussi égaux que possible');
  ok(c.meshTeeth.length === c.gears.length, 'meshTeeth : une valeur par rapport');
  ok(c.gears.every((g, i) => !i || g < c.gears[i - 1]), 'gears : rapports décroissants');
  ok(['flat', 'inline', 'vee'].includes(c.layout) && [1, 2, 4].includes(c.tips), 'layout (flat, inline, vee) ou tips (1, 2, 4) inconnu');
  ok(c.redline < c.tachMax && c.redline <= 9500, 'redline : sous tachMax et sous 9500 tr/min (table de remplissage limitée à 9600)');
  const vol = Math.PI / 4 * c.bore ** 2 * c.stroke * N * 1e-9; ok(Math.abs(vol / c.displacement - 1) < .01, `displacement ${(c.displacement * 1e6).toFixed(0)} cm³, mais alésage × course donne ${(vol * 1e6).toFixed(0)}`);
  const R = c.torqueRpm, T = c.torqueNm; ok(R.length === T.length && R[0] === 0 && R.at(-1) > c.redline && R.every((r, i) => !i || r > R[i - 1]), 'torqueRpm : même taille que torqueNm, croissant, de 0 à plus que redline');
  ok(Math.max(...c.header, ...c.collector, ...c.muffler, ...c.tail, c.crossover) < 4, 'longueur d’échappement de 4 m ou plus : ligne à retard trop courte');
  let pk = 0, pr = 0; for (let n = 500; n <= c.redline; n += 50) { let j = 0; while (j < R.length - 2 && n > R[j + 1]) j++; const p = (T[j] + (T[j + 1] - T[j]) * (n - R[j]) / (R[j + 1] - R[j])) * n / 7023.5; if (p > pk) { pk = p; pr = n; } }
  const said = +(c.sub.match(/([\d.]+)\s*ch\b/) || [])[1]; ok(said > 0 && Math.abs(pk / said - 1) < .04, `puissance ${pk.toFixed(0)} ch à ${pr}, sous-titre : ${said || 'absente'}`);
  const v = c.gears.map(g => (c.redline * Math.PI / 30 / (g * c.final) * c.wheelR * 3.6).toFixed(0));
  console.log(`       ${pk.toFixed(0)} ch à ${pr} tr/min, ${Math.max(...T)} Nm ; vitesse à ${c.redline} tr/min par rapport : ${v.join(' / ')} km/h`);
  /* stabilité : démarrage, puis pleine charge à trois régimes */
  const e = engineCore(48000, c), L = new Float32Array(128), Q = new Float32Array(128), o = []; let nan = 0; e.set.phone = 0; e.start();
  const run = s => { let a = 0, k = 0; for (let i = 0; i < s * 375; i++) { e.process(L, Q, 128); for (const x of L) { if (Number.isFinite(x)) a += x * x; else nan++; k++; } } return (10 * Math.log10(a / k + 1e-12)).toFixed(1); };
  run(3); ok(e.tele[5] === 2, 'le moteur ne démarre pas'); o.push('ralenti ' + run(1));
  for (const f of [.4, .7, .98]) { e.set.hold = Math.round(c.redline * f); e.set.raw = 1; run(.7); o.push(e.set.hold + ' : ' + run(.5)); }
  ok(!nan, `son divergent, ${nan} échantillons non finis`); console.log('       niveau (dB) ' + o.join(', '));
}
console.log(bad ? `\n${bad} échec(s)` : '\nTout passe'); process.exit(bad ? 1 : 0);
