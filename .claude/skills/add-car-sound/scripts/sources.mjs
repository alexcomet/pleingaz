// The only two sites the scripts download from, and how each one states its licences.
const UA = 'engine-reference-tool/1.0';
export const HOSTS = [/^archive\.org$/, /^[a-z0-9-]+(\.[a-z]{2})?\.archive\.org$/, /^commons\.wikimedia\.org$/, /^upload\.wikimedia\.org$/];
export const AUDIO = /\.(wav|flac|mp3|ogg|oga|opus|m4a|aif|aiff)$/i;
export const size = b => b ? (b / 1e6).toFixed(1) + ' MB' : 'size unknown';
const text = h => String(h ?? '').replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);

/** use: OK = free to use with credit; NC / ND = has a condition the user must weigh; NO = no usable licence */
export function licence(s) {
  const t = String(s || '').toLowerCase();
  const open = /creativecommons\.org\/(licenses|publicdomain)\/|^cc[ -]|public domain|^pd\b|cc0/.test(t);
  if (!open) return { use: 'NO', name: text(s) || 'no licence stated' };
  if (/[-/ ]nd\b/.test(t)) return { use: 'ND', name: text(s) };
  if (/[-/ ]nc\b/.test(t)) return { use: 'NC', name: text(s) };
  return { use: 'OK', name: text(s) };
}

/** fetch over https that only follows redirects between allowed hosts */
export async function get(url, signal = AbortSignal.timeout(60000)) {
  for (let hop = 0; hop < 6; hop++) {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.port || u.username || !HOSTS.some(h => h.test(u.hostname))) throw new Error('address not allowed: ' + u.origin);
    const r = await fetch(u, { redirect: 'manual', headers: { 'User-Agent': UA }, signal });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), u).href; continue; }
    if (!r.ok) throw new Error(`${u.hostname} answered ${r.status}`);
    return r;
  }
  throw new Error('too many redirects');
}
export async function api(url) {
  for (let i = 0; ; i++) {
    let d; try { d = await (await get(url)).json(); } catch (e) { if (i === 3 || !/answered (429|5\d\d)/.test(e.message)) throw e; d = { error: { code: 'busy' } }; }
    if (!d.error) return d;
    if (i === 3 || !/busy|maxlag|ratelimit/.test(d.error.code || '')) throw new Error(d.error.info || String(d.error));
    await new Promise(r => setTimeout(r, 2000 * 2 ** i));
  }
}

export async function archiveItem(id) {
  if (!/^\w[\w.-]*$/.test(id)) throw new Error('bad archive.org identifier');
  const d = await api('https://archive.org/metadata/' + id), m = d.metadata;
  if (!m) throw new Error('no such archive.org item: ' + id);
  const secs = l => !l ? 0 : String(l).includes(':') ? String(l).split(':').reduce((a, v) => a * 60 + +v, 0) : +l;
  return { title: text(m.title), author: text([].concat(m.creator || m.uploader || '').join(', ')), lic: licence(m.licenseurl), about: text(m.description), page: 'https://archive.org/details/' + id,
    files: (d.files || []).filter(f => AUDIO.test(f.name) && f.private !== 'true').map(f => ({ ref: `archive:${id}/${f.name}`, name: f.name, bytes: +f.size || 0, sec: secs(f.length), hash: ['md5', f.md5],
      url: `https://archive.org/download/${id}/${f.name.split('/').map(encodeURIComponent).join('/')}` })) };
}
export async function commonsFiles(q) {
  const d = await api('https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', prop: 'imageinfo', iiprop: 'url|size|sha1|mime|extmetadata', ...q }));
  return Object.values(d.query?.pages || {}).filter(p => p.imageinfo && AUDIO.test(p.title)).map(p => { const i = p.imageinfo[0], m = i.extmetadata || {};
    return { title: text(p.title), author: text(m.Artist?.value), lic: licence(m.LicenseShortName?.value), about: text(m.ImageDescription?.value), page: i.descriptionurl,
      files: [{ ref: 'commons:' + p.title, name: p.title.replace(/^[^:]+:/, ''), bytes: i.size, sec: i.duration, hash: ['sha1', i.sha1], url: i.url }] }; });
}
export async function resolve(ref) {
  let m;
  if ((m = /^archive:([^/]+)\/(.+)$/.exec(ref))) { const it = await archiveItem(m[1]), f = it.files.find(f => f.name === m[2]); if (!f) throw new Error('no such file in this item'); return { ...it, file: f }; }
  if ((m = /^commons:(.+)$/.exec(ref))) { const [it] = await commonsFiles({ titles: m[1] }); if (!it) throw new Error('no such audio file on Commons'); return { ...it, file: it.files[0] }; }
  throw new Error('expected archive:<item>/<file> or commons:File:<name>, as printed by find.mjs');
}
