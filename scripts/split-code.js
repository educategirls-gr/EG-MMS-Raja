// Splits Code.gs into numbered files, without changing a single character.
//
//   node scripts/split-code.js           look only: prints the plan and runs every check
//   node scripts/split-code.js --write   also writes the NN_Name.gs files and removes Code.gs
//
// Why it is safe:
//   1. Each file starts at a fixed line of text (an anchor), not a line number,
//      so it still cuts in the right places after Code.gs has changed (a new
//      person in EMP_ADD, say). An anchor that is missing or found twice stops it.
//   2. The files put back together are compared with Code.gs byte for byte.
//   3. Every file must parse on its own, so no cut falls inside a function.
//   4. The files are loaded one at a time into one empty scope, as Apps Script
//      does, and must give the same global names as Code.gs loaded whole.
// clasp pushes files in name order, so 01_ ... 23_ keep the order of Code.gs.
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'Code.gs');

// [file, anchor (the start of a line), lines above the anchor where the file begins]
const CUTS = [
  ['01_Config.gs',          null, 0],
  ['02_Cache.gs',           '//  CACHE HELPERS', 1],
  ['03_AdminTools.gs',      '//  DEMO / PRESENTATION HELPER', 1],
  ['04_Router.gs',          '//  ENTRY POINT', 1],
  ['05_SheetsApi.gs',       '//  RUN THIS ONCE to create Drive folder', 1],
  ['06_Login.gs',           'function LOGIN_debug(', 0],
  ['07_Dropdowns.gs',       '//  DROPDOWN DATA - Post', 1],
  ['08_PlanMeetings.gs',    '//  FEEDBACK ON A CONDUCTED MEETING', 1],
  ['09_ConductMeetings.gs', '//  CONDUCT MEETING - saves to Conducted sheet', 1],
  ['10_MeetingLists.gs',    '// ── Block Meetings: what a block officer sees', 0],
  ['11_Districts.gs',       '//  ZONE ALL MEETINGS - for Zone Meetings view', 1],
  ['12_Notifications.gs',   '//  COLLEAGUE MEETING NOTIFICATION EMAIL', 1],
  ['13_MonthlyReport.gs',   '//  EMPLOYEE LOOKUP BY NAME', 1],
  ['14_AI.gs',              '//  AI NARRATIVE - Mistral (primary)', 1],
  ['15_Tagging.gs',         'function tagOneMeeting_(', 0],
  ['16_Escalation.gs',      '//  TIER 2 - ESCALATION EMAILS', 1],
  ['17_Calendar.gs',        '//  TIER 2 - GOOGLE CALENDAR', 1],
  ['18_EmailJobs.gs',       '//  WEEKLY REMINDER (Monday', 1],
  ['19_Analytics.gs',       '//  EMPLOYEE MASTER (public)', 1],
  ['20_Employees.gs',       '// ── Employee master, with a copy that does not depend on Sheets', 0],
  ['21_StaffManage.gs',     '// ── Staff Manage page (27 Nov 2026)', 0],
  ['22_EditorFixes.gs',     'function EMP_add_now(', 0],
  ['23_EmployeeLookup.gs',  'function EMP_mirrorStatus(', 0]
];

function fail(msg) { console.error('STOPPED: ' + msg); process.exit(1); }

if (!fs.existsSync(SRC)) fail('Code.gs is not here; it may already be split.');
const text = fs.readFileSync(SRC, 'utf8');
const lines = text.split(/(?<=\n)/);            // each line keeps its own line ending

// 1. Where each file begins.
const starts = CUTS.map(function(c, i) {
  if (!c[1]) return 0;
  const hits = [];
  lines.forEach(function(l, n) { if (l.startsWith(c[1])) hits.push(n); });
  if (hits.length !== 1) fail(c[0] + ': anchor "' + c[1] + '" found ' + hits.length + ' times (must be once).');
  return hits[0] - c[2];
});
for (let i = 1; i < starts.length; i++) {
  if (starts[i] <= starts[i - 1]) fail(CUTS[i][0] + ' would start before ' + CUTS[i - 1][0] + '.');
}
const pieces = CUTS.map(function(c, i) {
  return { file: c[0], from: starts[i] + 1, to: i + 1 < starts.length ? starts[i + 1] : lines.length,
           text: lines.slice(starts[i], i + 1 < starts.length ? starts[i + 1] : lines.length).join('') };
});

// 2. Put back together, the same bytes.
if (pieces.map(p => p.text).join('') !== text) fail('the files put together are not the same as Code.gs.');

// 3. Each file parses on its own.
pieces.forEach(function(p) {
  try { new vm.Script(p.text, { filename: p.file }); }
  catch (e) { fail(p.file + ' does not parse on its own (a cut inside a function?): ' + e.message); }
});

// 4. Loaded one at a time, as Apps Script does, the same global names as Code.gs whole.
function globalsOf(srcs) {
  const ctx = vm.createContext({});
  srcs.forEach(function(s, i) { vm.runInContext(s, ctx, { filename: 'part' + i }); });
  return Object.keys(ctx).sort();
}
const whole = globalsOf([text]), split = globalsOf(pieces.map(p => p.text));
if (whole.join(',') !== split.join(',')) fail('loading the files one by one gives different global names than Code.gs.');

// The plan.
console.log('Code.gs: ' + lines.length + ' lines, ' + whole.length + ' global names. Every check passed.\n');
pieces.forEach(function(p) {
  const fns = (p.text.match(/^(async )?function /gm) || []).length;
  console.log('  ' + p.file.padEnd(24) + ('lines ' + p.from + '-' + p.to).padEnd(18) +
              String(p.to - p.from + 1).padStart(5) + ' lines' + String(fns).padStart(5) + ' functions');
});

if (process.argv.indexOf('--write') < 0) {
  console.log('\nNothing written (look only). Run with --write to make the files.');
  process.exit(0);
}
pieces.forEach(function(p) {
  const out = path.join(ROOT, p.file);
  if (fs.existsSync(out)) fail(p.file + ' already exists; nothing was written.');
});
pieces.forEach(function(p) { fs.writeFileSync(path.join(ROOT, p.file), p.text, 'utf8'); });
fs.unlinkSync(SRC);
console.log('\nWritten ' + pieces.length + ' files and removed Code.gs.');
