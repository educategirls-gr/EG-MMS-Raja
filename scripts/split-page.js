// One-time: makes a page's source folder in web/ (page.html, style.css,
// js/NN_*.js) out of the built page in docs/, without changing a character.
// Used for the officer app and the analytics portal on 7 Dec 2026.
//
//   node scripts/split-page.js report           look only: the plan and every check
//   node scripts/split-page.js report --write   also writes web/report/
//
// Checks: the parts built back together (scripts/page-build.js) are the page
// byte for byte, and every script part parses on its own, so no cut falls
// inside a function. The page in docs/ is not touched.
const fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os');
const { PAGES, assemble } = require('./page-build');
const H = '  // ── ';   // a section heading inside a script

// For each inline <script> block, in order: null leaves it in page.html;
// a list cuts it at those headings into [file, heading] parts (null heading:
// the start of the block).
const PLANS = {
  dashboard: [
    [['js/01_setup.js', null], ['js/02_api.js', H + 'API helpers'], ['js/03_navigation.js', H + 'View navigation'],
     ['js/04_manage.js', H + 'Manage Meetings'], ['js/05_conduct.js', H + 'Conduct ─'],
     ['js/06_my_meetings.js', H + 'My Meetings (conducted'], ['js/07_meeting_lists.js', H + 'District Meetings'],
     ['js/08_plan_form.js', H + 'Dropdowns'], ['js/09_voice_feedback.js', H + 'Voice note'],
     ['js/10_plan_tools.js', H + 'Plan draft'], ['js/11_staff_manage.js', H + 'Helpers'],
     ['js/12_ui.js', H + 'Success Modal']],
    [['js/13_hindi.js', null]]
  ],
  report: [
    null,   // the three lines in <head> that mark an embedded page: left in page.html
    [['js/01_setup.js', null], ['js/02_data.js', H + 'Static snapshot layer'], ['js/03_overview.js', H + 'Dashboard (Overview)'],
     ['js/04_drill_down.js', H + 'Drill-down from the Overview'], ['js/05_stakeholders.js', H + 'Relationship Health'],
     ['js/06_district_reports.js', H + 'District Reports'], ['js/07_team_performance.js', H + 'Team Performance'],
     ['js/08_init.js', H + 'Init']],
    [['js/09_chatbot.js', null]]
  ]
};

function fail(msg) { console.error('STOPPED: ' + msg); process.exit(1); }
const name = process.argv[2];
if (!PAGES[name] || !PLANS[name]) fail('say which page: ' + Object.keys(PLANS).join(' or '));
const SRC = PAGES[name].out, DEST = PAGES[name].dir;
const text = fs.readFileSync(SRC, 'utf8');
const L = text.split(/(?<=\n)/);
const T = L.map(l => l.trim());
const all = s => T.reduce((a, t, i) => (t === s ? a.concat(i) : a), []);
const st = all('<style>'), stEnd = all('</style>'), sc = all('<script>'), scEnd = all('</script>');
if (st.length !== 1 || stEnd.length !== 1) fail('expected one <style> block');
const plan = PLANS[name];
if (sc.length !== plan.length || scEnd.length !== plan.length) fail('expected ' + plan.length + ' inline <script> blocks, found ' + sc.length);

// Ranges of lines to lift out of the page: [from, to, [files...]]
const files = {}, cuts = [[st[0] + 1, stEnd[0], ['style.css']]];
files['style.css'] = L.slice(st[0] + 1, stEnd[0]).join('');
plan.forEach(function(parts, b) {
  if (!parts) return;
  const from = sc[b] + 1, to = scEnd[b];
  const starts = parts.map(function(p) {
    if (!p[1]) return from;
    const hits = [];
    for (let i = from; i < to; i++) if (L[i].startsWith(p[1])) hits.push(i);
    if (hits.length !== 1) fail(p[0] + ': heading "' + p[1].trim() + '" found ' + hits.length + ' times in script block ' + (b + 1));
    return hits[0];
  });
  for (let i = 1; i < starts.length; i++) if (starts[i] <= starts[i - 1]) fail(parts[i][0] + ' is out of order');
  parts.forEach(function(p, i) { files[p[0]] = L.slice(starts[i], i + 1 < starts.length ? starts[i + 1] : to).join(''); });
  cuts.push([from, to, parts.map(p => p[0])]);
});
cuts.sort((a, b) => a[0] - b[0]);
let page = '', at = 0;
cuts.forEach(function(c) {
  page += L.slice(at, c[0]).join('') + c[2].map(f => '<!-- @include ' + f + ' -->\n').join('');
  at = c[1];
});
page += L.slice(at).join('');

Object.keys(files).filter(f => f.endsWith('.js')).forEach(function(f) {
  try { new vm.Script(files[f], { filename: f }); }
  catch (e) { fail(f + ' does not parse on its own (a cut inside a block?): ' + e.message); }
});

function writeAll(dir) {
  fs.mkdirSync(path.join(dir, 'js'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'page.html'), page, 'utf8');
  Object.keys(files).forEach(f => fs.writeFileSync(path.join(dir, f), files[f], 'utf8'));
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'page-'));
writeAll(tmp);
const back = assemble(tmp).html;
fs.rmSync(tmp, { recursive: true, force: true });
if (back !== text) fail('the parts built back together are not the same as ' + path.relative(process.cwd(), SRC));

const n = s => s.split('\n').length - 1;
console.log(path.basename(SRC) + ': ' + n(text) + ' lines. Every check passed.\n');
console.log('  page.html'.padEnd(30) + String(n(page)).padStart(6) + ' lines');
Object.keys(files).forEach(f => console.log(('  ' + f).padEnd(30) + String(n(files[f])).padStart(6) + ' lines'));

if (process.argv.indexOf('--write') < 0) { console.log('\nNothing written (look only). Run with --write.'); process.exit(0); }
if (fs.existsSync(DEST)) fail(path.relative(process.cwd(), DEST) + ' already exists; nothing was written.');
writeAll(DEST);
console.log('\nWritten ' + path.relative(process.cwd(), DEST) + '/ (' + (Object.keys(files).length + 1) + ' files). ' + path.basename(SRC) + ' is unchanged.');
