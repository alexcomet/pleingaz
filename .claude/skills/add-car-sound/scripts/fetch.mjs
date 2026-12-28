// Show one recording's facts, then download it only with --yes.
// Usage: node fetch.mjs <ref from find.mjs> --car <id> [--yes] [--accept NC|ND]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { args, die } from './lib.mjs';
import { resolve, get, size } from './sources.mjs';
const a = args(), ref = a._[0], MAX = 150e6;
if (!ref || !/^[a-z0-9]+$/i.test(a.car || '')) die('usage: node fetch.mjs <ref> --car <id> [--yes]');
const it = await resolve(ref).catch(e => die(e.message)), f = it.file;
console.log(`File     ${f.name}\nSource   ${it.page}\nAuthor   ${it.author || 'unknown'}\nLicence  ${it.lic.name} [${it.lic.use}]\nSize     ${size(f.bytes)}`);
if (it.lic.use === 'NO') die('no licence that allows reuse: not downloading');
if (it.lic.use !== 'OK' && a.accept !== it.lic.use) die(`${it.lic.use} licence: ask the user whether their use fits it, then pass --accept ${it.lic.use}`);
if (!f.bytes || f.bytes > MAX) die('size unknown or above 150 MB: pick a smaller file or format');
if (!a.yes) { console.log('\nNothing downloaded. Once the user has agreed to this file, run again with --yes.'); process.exit(0); }

// Outside the repository, so that no recording can be committed or deployed by accident
const dir = path.join(os.homedir(), '.cache', 'pleingaz-sounds', a.car), out = path.join(dir, path.basename(f.name).replace(/[^\w.-]+/g, '_').replace(/^\.+/, '_'));
const chunks = []; let n = 0;
// A slow server is fine, a silent one is not: give up after 60 s without data
const ctl = new AbortController(); let timer, shown = Date.now(); const alive = () => { clearTimeout(timer); timer = setTimeout(() => ctl.abort(new Error('no data for 60 s')), 60000); };
try { alive(); const r = await get(f.url, ctl.signal); for await (const c of r.body) { alive(); n += c.length; if (Date.now() - shown > 15000) { shown = Date.now(); console.log(`  ${size(n)} of ${size(f.bytes)}`); } if (n > MAX) throw new Error('larger than announced'); chunks.push(c); } clearTimeout(timer); } catch (e) { die('download failed: ' + e.message); }
const b = Buffer.concat(chunks), h = b.toString('latin1', 0, 12);
if (f.hash[1] && createHash(f.hash[0]).update(b).digest('hex') !== f.hash[1]) die('checksum differs from the one the site publishes: discarded');
if (!(/^(RIFF|RF64).{4}WAVE|^fLaC|^ID3|^OggS|^FORM.{4}AIF|^.{4}ftyp/s.test(h) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0))) die('the content is not audio: discarded');
fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(out, b, { mode: 0o600 });
const log = path.join(dir, 'sources.json'), L = fs.existsSync(log) ? JSON.parse(fs.readFileSync(log, 'utf8')) : [];
fs.writeFileSync(log, JSON.stringify([...L.filter(s => s.file !== out), { file: out, title: it.title, author: it.author, licence: it.lic.name, page: it.page, fetched: new Date().toISOString().slice(0, 10) }], null, 2));
console.log(`\nSaved    ${out}\nCredits  ${log}`);
