// Search openly licensed recordings of a car. Downloads nothing.
// Usage: node find.mjs "BMW M3 E92" [--limit 8]
import { args, die } from './lib.mjs';
import { licence, api, archiveItem, commonsFiles, size } from './sources.mjs';
const a = args(), car = a._.join(' ').trim(), limit = +a.limit || 8;
if (!car) die('usage: node find.mjs "make model"');
const words = car.split(/\s+/).map(w => w.replace(/[^\p{L}\p{N}.-]/gu, '')).filter(Boolean);
const show = r => console.log(`\n[${r.lic.use}] ${r.title}\n  by ${r.author || 'unknown'}, ${r.lic.name}\n  ${r.page}${r.about ? `\n  "${r.about}"` : ''}` + r.files.map(f => `\n  ${f.ref}  (${size(f.bytes)}, ${f.sec ? Math.round(f.sec) + ' s' : 'length unknown'})`).join(''));
let hits = 0, failed = 0;

console.log('== Internet Archive');
try {
  const q = `${words.join(' AND ')} AND (engine OR exhaust OR sound OR moteur OR echappement) AND mediatype:audio AND licenseurl:*`;
  const r = await api('https://archive.org/advancedsearch.php?' + new URLSearchParams([['q', q], ['fl[]', 'identifier'], ['rows', String(limit)], ['output', 'json']]));
  for (const d of r.response.docs) { const it = await archiveItem(d.identifier); if (it.files.length) { show({ ...it, files: it.files.slice(0, 6) }); hits++; } }
  if (!r.response.docs.length) console.log('nothing');
} catch (e) { failed++; console.log('search failed: ' + e.message); }

console.log('\n== Wikimedia Commons');
try {
  const L = await commonsFiles({ generator: 'search', gsrnamespace: '6', gsrlimit: String(limit), gsrsearch: words.join(' ') + ' filetype:audio' });
  for (const f of L) { show(f); hits++; }
  if (!L.length) console.log('nothing');
} catch (e) { failed++; console.log('search failed: ' + e.message); }

const q = encodeURIComponent(car + ' engine sound');
console.log(`\n${hits} candidate(s)${failed ? `, but ${failed} site(s) could not be searched: try again later before concluding that nothing exists` : ''}. Read each title and description: a search hit is not proof that it is the right car.

Pages for the user to open (these scripts never download from them):
  Freesound    https://freesound.org/search/?q=${encodeURIComponent(car)}   (free account needed to download)
  YouTube      https://www.youtube.com/results?search_query=${q}   (listening only)
  Dailymotion  https://www.dailymotion.com/search/${q}/videos   (listening only)`);
