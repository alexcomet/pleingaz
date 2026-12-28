// Track engine speed through a recording and list the steady passages worth comparing.
// Usage: node analyze.mjs <audio> --cyl 8 [--min 500] [--max 8500] [--from 0] [--to 60] [--json out.json]
import fs from 'node:fs';
import { args, die, decode, power, rpmAt, rms, db, SR } from './lib.mjs';
const a = args(), cyl = +a.cyl; if (!a._[0] || !(cyl > 1)) die('usage: node analyze.mjs <audio> --cyl N [--min rpm] [--max rpm]');
const lo = +a.min || 500, hi = +a.max || 8500, x = decode(a._[0]), from = (+a.from || 0) * SR, to = Math.min(x.length, a.to ? a.to * SR : x.length);
const n = 32768, hop = 12000, rows = [];
for (let at = from; at + n <= to; at += hop) { const w = x.subarray(at, at + n); let clip = 0; for (const v of w) if (Math.abs(v) > 0.985) clip++; rows.push({ t: at / SR, level: db(rms(w)), clip, ...rpmAt(x, at, n, cyl, lo, hi) }); }
if (!rows.length) die('recording shorter than 0.7 s');
// One window at exactly half or double its neighbours is a misreading: engines do not jump an octave in a quarter of a second
const raw = rows.map(r => r.rpm); rows.forEach((r, i) => { const m = raw.slice(Math.max(0, i - 4), i + 5).sort((p, q) => p - q), k = r.rpm / m[m.length >> 1]; if (Math.abs(k - 2) < 0.08) r.rpm /= 2; else if (Math.abs(k - 0.5) < 0.02) r.rpm *= 2; });
const SURE = 7;
// The same over a longer run: a stretch that sits at double (or half) the speed on both sides of it
for (let i = 0; i < rows.length;) { let j = i; while (j + 1 < rows.length && Math.abs(rows[j + 1].rpm / rows[j].rpm - 1) < 0.06) j++;
  const p = rows[i - 1]?.rpm, q = rows[j + 1]?.rpm; for (const k of [2, 0.5]) if (p && q && Math.abs(rows[i].rpm / p / k - 1) < 0.05 && Math.abs(rows[j].rpm / q / k - 1) < 0.05) for (let r = i; r <= j; r++) rows[r].rpm /= k; i = j + 1; }
// Music scores as a perfect engine. It gives itself away by stepping between notes of the tempered scale, where an engine glides
const note = r => { const m = 69 + 12 * Math.log2(r.rpm * cyl / 120 / 440); return [Math.round(m), Math.abs(m - Math.round(m))]; };
for (const r of rows) { const near = rows.filter(q => q.score >= SURE && Math.abs(q.t - r.t) <= 6).map(note); const count = {}; for (const [m, c] of near) if (c < 0.15) count[m] = (count[m] || 0) + 1;
  r.music = near.length >= 12 && near.filter(m => m[1] < 0.15).length / near.length > 0.6 && Object.values(count).filter(v => v >= 2).length >= 3; }
const segs = []; let cur = [];
const flush = () => { if (cur.length >= 4) { const r = cur.map(c => c.rpm).sort((p, q) => p - q)[cur.length >> 1], s = cur.reduce((p, c) => p + c.score, 0) / cur.length;
  segs.push({ start: +cur[0].t.toFixed(2), dur: +((cur.length - 1) * hop / SR + n / SR).toFixed(2), rpm: Math.round(r), confidence: +s.toFixed(1), level: +(cur.reduce((p, c) => p + c.level, 0) / cur.length).toFixed(1), clipped: cur.some(c => c.clip > 20), music: cur.some(c => c.music) }); } cur = []; };
for (const r of rows) { if (r.score < SURE || (cur.length && Math.abs(r.rpm / cur[0].rpm - 1) > 0.04)) flush(); if (r.score >= SURE) cur.push(r); } flush();
const sure = rows.filter(r => r.score >= SURE);
console.log(`${(x.length / SR).toFixed(1)} s, engine speed readable in ${Math.round(100 * sure.length / rows.length)} % of it`);
if (sure.length) console.log(`from ${Math.round(Math.min(...sure.map(r => r.rpm)))} to ${Math.round(Math.max(...sure.map(r => r.rpm)))} rpm (single windows can be wrong: trust the passages below)`);
const step = Math.max(1, Math.ceil(rows.length / 40));
console.log('\n   time    level    rpm   confidence   runner-up'); for (let i = 0; i < rows.length; i += step) { const r = rows[i]; console.log(`${r.t.toFixed(1).padStart(7)} ${r.level.toFixed(1).padStart(8)} ${r.score >= SURE ? String(Math.round(r.rpm)).padStart(6) : '     ?'} ${r.score.toFixed(1).padStart(12)} ${Math.round(r.alt).toString().padStart(8)} (${r.altScore.toFixed(1)})`); }
console.log(segs.length ? '\nSteady passages:' : '\nNo steady passage found. Check --cyl, narrow --min/--max, or use another recording.');
for (const s of segs.sort((p, q) => p.rpm - q.rpm)) console.log(`  ${s.start} s for ${s.dur} s: ${s.rpm} rpm, confidence ${s.confidence}, ${s.level} dB${s.clipped ? ', CLIPPED, avoid' : ''}${s.music ? ', MUSIC? avoid unless listened to' : ''}`);
if (a.json) { fs.writeFileSync(a.json, JSON.stringify({ file: fs.realpathSync(a._[0]), cyl, segments: segs }, null, 2)); console.log('\nWritten to ' + a.json); }
