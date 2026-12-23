// The one record of which modules have been fact-checked, and the stamp that writes it into every page.
//
//   node tools/review-status.mjs           write robots tags, the app script's CHECKED list, status lines, the footer's advice line, report links and sitemap.xml
//   node tools/review-status.mjs --check   exit 1 if any page or the sitemap differs from this record
//
// Indexing is an allow list: only the home page and CHECKED modules may be indexed. A module joins CHECKED after
// every statement on it has been checked against references. Then rerun this script and commit the result.
import { readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://bugs-and-cells.quentin.software';
const MAIL = 'moshe@quentin.software';
const CHECKED_ON = '20 November 2026';
// The first line of the footer on every page. Change it here only, then rerun this script.
export const DISCLAIMER = 'Not medical advice. Bugs &amp; Cells is a free study aid. For a health question, ask a clinician.';

// Results of the 2026-11-20 check: launch/r-medicalschool.md, "Why the sample has 3 pages, not 5".
export const CHECKED = ['gram', 'patterns', 'hyper'];
// Checked and found to hold a statement a reference contradicts or shows to be outdated; not corrected yet.
export const FLAGGED = ['abx', 'thrombo', 'infarct', 'neo', 'adapt', 'shock', 'healing', 'edema'];
// Everything else is unchecked.

export const indexable = id => id === 'home' || CHECKED.includes(id);
export const robotsOf = id => indexable(id) ? 'index,follow,max-image-preview:large' : 'noindex,follow';
const urlOf = id => `${ORIGIN}/${id === 'home' ? '' : id + '/'}`;
export const mailOf = id => `mailto:${MAIL}?subject=${encodeURIComponent('Error on Bugs & Cells: ' + (id === 'home' ? 'home page' : '/' + id + '/'))}&body=${encodeURIComponent(`Page: ${urlOf(id)}\r\n\r\nWhat is wrong:\r\n\r\nA source, if you have one:\r\n`)}`;
const attr = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

export function statusOf(id) {
  if (CHECKED.includes(id)) return ['ok', 'Checked against references', `An AI-assisted check on ${CHECKED_ON} found no errors on this page. No clinician has reviewed it.`];
  if (FLAGGED.includes(id)) return ['bad', 'Known problems', `An AI-assisted check on ${CHECKED_ON} found statements here that look wrong or out of date. They have not been corrected yet, so check this topic in your course text.`];
  return ['todo', 'Not yet reviewed', 'Nobody has checked this page against references yet. Confirm anything important in your course text.'];
}
const homeStatus = n => ['todo', 'Mostly unreviewed', `${CHECKED.length} of the ${n} modules have been checked against references so far, and none by a clinician. Each module says where it stands.`];
const statusHtml = ([cls, label, text]) => `<p class="rstat ${cls}" data-rstat><b>${label}</b> ${text}</p>`;

/** Index just after the </div> that closes the <div> at `open`. */
function closeOf(html, open) {
  const tag = /<(\/?)div\b[^>]*>/g;
  tag.lastIndex = open;
  for (let depth = 0, m; (m = tag.exec(html));) if ((depth += m[1] ? -1 : 1) === 0) return tag.lastIndex;
  throw new Error('unclosed header');
}

function stamp(html, pageId) {
  const ids = [...html.matchAll(/<section class="mod[^"]*" id="m-([a-z]+)" data-mod="\1"/g)].map(m => m[1]);
  html = html.replace(/<meta name="robots" content="[^"]*">/, `<meta name="robots" content="${robotsOf(pageId)}">`);
  html = html.replace(/\n *<p class="rstat [^\n]*/g, '');
  for (const id of ids) {
    const at = html.indexOf(`id="m-${id}" data-mod="${id}"`);
    const open = html.indexOf(id === 'home' ? '<div class="hero">' : '<div class="mhead">', at);
    if (at < 0 || open < 0 || open > html.indexOf('</section>', at)) throw new Error(`no header found in module ${id}`);
    const cut = closeOf(html, open);
    html = html.slice(0, cut) + '\n  ' + statusHtml(id === 'home' ? homeStatus(ids.length - 1) : statusOf(id)) + html.slice(cut);
  }
  html = html.replace(/const CHECKED=\[[^\]]*\];/, `const CHECKED=${JSON.stringify(CHECKED).replace(/"/g, "'")};`);
  html = html.replace(/\n *<p data-disclaimer>[^\n]*/g, '').replace('<footer class="pgfoot">', `$&\n  <p data-disclaimer>${DISCLAIMER}</p>`);
  return html.replace(/(<a id="reportLink" href=")[^"]*/, (_, a) => a + attr(mailOf(pageId)));
}

function sitemap(old) {
  const last = Object.fromEntries([...old.matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)</g)].map(m => [m[1], m[2]]));
  const today = new Date().toISOString().slice(0, 10);
  const rows = ['home', ...CHECKED].map(id => `  <url><loc>${urlOf(id)}</loc><lastmod>${last[urlOf(id)] || today}</lastmod><priority>${id === 'home' ? '1.0' : '0.8'}</priority></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join('\n')}\n</urlset>\n`;
}

/** Every file whose content differs from the record, as [path, wanted content]. */
export function stale() {
  const files = [['home', join(ROOT, 'index.html')]];
  for (const d of readdirSync(ROOT)) {
    const f = join(ROOT, d, 'index.html');
    try { if (statSync(f).isFile()) files.push([d, f]); } catch {}
  }
  const out = [];
  for (const [id, f] of files) { const now = readFileSync(f, 'utf8'), want = stamp(now, id); if (now !== want) out.push([f, want]); }
  const sm = join(ROOT, 'sitemap.xml'), now = readFileSync(sm, 'utf8'), want = sitemap(now);
  if (now !== want) out.push([sm, want]);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const diff = stale();
  if (process.argv.includes('--check')) { diff.forEach(([f]) => console.log('STALE ' + f)); process.exit(diff.length ? 1 : 0); }
  diff.forEach(([f, want]) => writeFileSync(f, want));
  console.log(`${diff.length} file(s) updated`);
}
