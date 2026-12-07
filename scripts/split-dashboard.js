// One-time: makes web/dashboard/ (page.html, style.css, js/NN_*.js) out of
// docs/dashboard.html, without changing a character (7 Dec 2026).
//
//   node scripts/split-dashboard.js           look only: the plan and every check
//   node scripts/split-dashboard.js --write   also writes web/dashboard/
//
// Checks: the parts built back together (scripts/dashboard-build.js) are
// docs/dashboard.html byte for byte, and every script part parses on its own,
// so no cut falls inside a function. docs/dashboard.html itself is not touched.
const fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os');
const { assemble } = require('./dashboard-build');
const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'docs', 'dashboard.html');
const DEST = path.join(ROOT, 'web', 'dashboard');

// The first script block, cut at its section headings: [file, heading]
const JS_A = [
  ['js/01_setup.js',          null],
  ['js/02_api.js',            '  // ── API helpers'],
  ['js/03_navigation.js',     '  // ── View navigation'],
  ['js/04_manage.js',         '  // ── Manage Meetings'],
  ['js/05_conduct.js',        '  // ── Conduct ─'],
  ['js/06_my_meetings.js',    '  // ── My Meetings (conducted'],
  ['js/07_meeting_lists.js',  '  // ── District Meetings'],
  ['js/08_plan_form.js',      '  // ── Dropdowns'],
  ['js/09_voice_feedback.js', '  // ── Voice note'],
  ['js/10_plan_tools.js',     '  // ── Plan draft'],
  ['js/11_staff_manage.js',   '  // ── Helpers'],
  ['js/12_ui.js',             '  // ── Success Modal']
];
const JS_B = 'js/13_hindi.js';   // the second script block, whole

function fail(msg) { console.error('STOPPED: ' + msg); process.exit(1); }
const text = fs.readFileSync(SRC, 'utf8');
const L = text.split(/(?<=\n)/);
const trimmed = L.map(l => l.trim());
function once(s) {
  const hits = []; trimmed.forEach((t, i) => { if (t === s) hits.push(i); });
  return hits;
}
const st = once('<style>'), stEnd = once('</style>'), sc = once('<script>'), scEnd = once('</script>');
if (st.length !== 1 || stEnd.length !== 1) fail('expected one <style> block');
if (sc.length !== 2 || scEnd.length !== 2) fail('expected two inline <script> blocks, found ' + sc.length);

// Where each piece of the first block starts.
const aFrom = sc[0] + 1, aTo = scEnd[0];          // content lines [aFrom, aTo)
const starts = JS_A.map(function(p) {
  if (!p[1]) return aFrom;
  const hits = [];
  for (let i = aFrom; i < aTo; i++) if (L[i].startsWith(p[1])) hits.push(i);
  if (hits.length !== 1) fail(p[0] + ': heading "' + p[1].trim() + '" found ' + hits.length + ' times in the first script');
  return hits[0];
});
for (let i = 1; i < starts.length; i++) if (starts[i] <= starts[i - 1]) fail(JS_A[i][0] + ' is out of order');

const files = {};
files['style.css'] = L.slice(st[0] + 1, stEnd[0]).join('');
JS_A.forEach(function(p, i) { files[p[0]] = L.slice(starts[i], i + 1 < starts.length ? starts[i + 1] : aTo).join(''); });
files[JS_B] = L.slice(sc[1] + 1, scEnd[1]).join('');

const inc = f => '<!-- @include ' + f + ' -->\n';
const page = L.slice(0, st[0] + 1).join('') + inc('style.css') +
             L.slice(stEnd[0], aFrom).join('') + JS_A.map(p => inc(p[0])).join('') +
             L.slice(aTo, sc[1] + 1).join('') + inc(JS_B) +
             L.slice(scEnd[1]).join('');

// Every script part parses on its own.
Object.keys(files).filter(f => f.endsWith('.js')).forEach(function(f) {
  try { new vm.Script(files[f], { filename: f }); }
  catch (e) { fail(f + ' does not parse on its own (a cut inside a block?): ' + e.message); }
});

// Built back together: the same bytes. Tried in a scratch folder first.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-'));
function writeAll(dir) {
  fs.mkdirSync(path.join(dir, 'js'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'page.html'), page, 'utf8');
  Object.keys(files).forEach(f => fs.writeFileSync(path.join(dir, f), files[f], 'utf8'));
}
writeAll(tmp);
const back = assemble(tmp).html;
fs.rmSync(tmp, { recursive: true, force: true });
if (back !== text) fail('the parts built back together are not the same as docs/dashboard.html');

const n = s => s.split('\n').length - 1;
console.log('docs/dashboard.html: ' + L.length + ' lines. Every check passed.\n');
console.log('  page.html'.padEnd(28) + String(n(page)).padStart(6) + ' lines');
Object.keys(files).forEach(f => console.log(('  ' + f).padEnd(28) + String(n(files[f])).padStart(6) + ' lines'));

if (process.argv.indexOf('--write') < 0) { console.log('\nNothing written (look only). Run with --write.'); process.exit(0); }
if (fs.existsSync(DEST)) fail('web/dashboard already exists; nothing was written.');
writeAll(DEST);
console.log('\nWritten web/dashboard/ (' + (Object.keys(files).length + 1) + ' files). docs/dashboard.html is unchanged.');
