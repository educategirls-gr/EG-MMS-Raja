// Drill-down from the Overview (4 Dec 2026): every number on the Overview opens
// the meetings behind it. The numbers come from getDashboardStats and the lists
// from getReportData, so this runs the REAL Code.gs on one set of sheets and
// the REAL drill-down code from report.html on its answer, and checks that each
// number equals the length of the list it opens. Also: a meeting is counted in
// the month it was held, a postponed meeting keeps its type, the way a list
// opens up (district, then block; a level of one passed over), and the
// district a list is about.
//   node scripts/tests/drill-down.test.js
const fs = require('fs'), vm = require('vm');
const src = fs.readFileSync('Code.gs', 'utf8');
const page = fs.readFileSync('docs/report.html', 'utf8');

const cache = {}, props = {}, noop = () => {};
const SEEMA = 'seema.pankaj@educategirls.ngo', RAVI = 'ravi.kumar@educategirls.ngo', ASHA = 'asha.rawat@educategirls.ngo';
const RAJAT = 'rajat.sharma@educategirls.ngo', TEST = 'alok.mohan@educategirls.ngo';
props.EMP_MIRROR_N = '1';
props.EMP_MIRROR_0 = JSON.stringify({ [RAJAT]: { district: '', districts: [''], name: 'Rajat Sharma', designation: 'State Program Manager', role: 'State', email: RAJAT } });

// Plan Meetings: A id, B district, C officer, D post, E email, F date, I type,
// J official, K post, L purpose, N status, X official's block, Y department.
function plan(id, dist, who, email, date, type, name, purpose, status, block, dept) {
  const r = new Array(25).fill('');
  Object.assign(r, { 0: id, 1: dist, 2: who, 3: 'Program Coordinator', 4: email, 5: date, 6: '11:00 AM', 8: type,
                     9: name, 10: 'Chief Block Education Officer/BEO', 11: purpose, 13: status, 23: block, 24: dept });
  return r;
}
// Conducted Meetings: N conduct date, Q photos, R MoM, AE official's block, AG department.
function held(p, date, mom, photo) {
  const r = new Array(34).fill('');
  [0, 1, 2, 3, 4, 8, 9, 10, 11].forEach(i => { r[i] = p[i]; });
  Object.assign(r, { 5: p[5], 13: date, 16: photo || '', 17: mom || '', 30: p[23], 32: p[24] });
  return r;
}
const P = [
  plan('MTG-1', 'BARMER', 'Seema Pankaj', SEEMA, '2026-10-05', 'One-on-One',    'Ramesh Meena', 'Enrollment',          'Conducted', 'BAITU',   'Education Department'),
  plan('MTG-2', 'BARMER', 'Seema Pankaj', SEEMA, '2026-11-03', 'Group Meeting', 'K.K. Sharma',  'Planning',            'Conducted', 'BAITU',   'Education Department'),
  plan('MTG-3', 'BARMER', 'Ravi Kumar',   RAVI,  '2026-11-10', 'Field Visit',   'Sunita Jain',  'Enrollment',          'Planned',   'CHOHTAN', 'Panchayati Raj Department'),
  plan('MTG-4', 'JALORE', 'Asha Rawat',   ASHA,  '2026-11-12', 'One-on-One',    'Om Prakash',   'Enrollment',          'Cancelled', 'JALORE',  ''),
  plan('MTG-5', 'JALORE', 'Asha Rawat',   ASHA,  '2026-11-20', 'One-on-One',    'Om Prakash',   'Report Submission',   'Postponed', 'SAYLA',   'Education Department'),
  plan('MTG-6', 'JALORE', 'Asha Rawat',   ASHA,  '2026-11-30', 'Joint Visit',   'Meena Devi',   'Planning',            'Conducted', 'SAYLA',   'Education Department'),
  plan('MTG-7', 'BARMER', 'Ravi Kumar',   RAVI,  '2026-11-25', 'One-on-One',    'Sunita Jain',  'Enrollment',          'Follow-up', 'CHOHTAN', ''),
  plan('MTG-8', '',       'Rajat Sharma', RAJAT, '2026-11-15', 'One-on-One',    'R.S. Meena',   'Networking and Liaisoning', 'Conducted', '', 'District Administration / Collectorate'),
  plan('MTG-9', 'BARMER', 'Alok Mohan',   TEST,  '2026-11-16', 'One-on-One',    'Test Official', 'Enrollment',         'Conducted', 'BAITU',   'Education Department')
];
const sheets = {
  Employee_DB: [['District', 'Block', 'Name', 'Designation', 'Email', 'Role'],
    ['BARMER', 'BAITU', 'Seema Pankaj', 'Program Coordinator', SEEMA, 'Field'],
    ['BARMER', 'CHOHTAN', 'Ravi Kumar', 'Program Coordinator', RAVI, 'Field'],
    ['JALORE', 'SAYLA', 'Asha Rawat', 'Program Coordinator', ASHA, 'Field'],
    ['', '', 'Rajat Sharma', 'State Program Manager', RAJAT, 'State'],
    ['', '', 'Alok Mohan', 'Test User', TEST, 'State']],
  'Plan Meetings': [['Meeting ID']].concat(P.map(r => r.slice())),
  'Conducted Meetings': [['Meeting ID'],
    held(P[0], '2026-10-06', 'https://docs/mom-1', 'https://drive/photos-1'),
    held(P[1], '2026-11-03', ''),
    held(P[5], '2026-12-02', 'https://docs/mom-6'),          // planned for 30 Nov, held on 2 Dec
    held(P[7], '2026-11-15', 'https://docs/mom-8'),
    held(P[8], '2026-11-16', 'https://docs/mom-9')],
  'Postponed Meetings': [['Meeting ID'], ['MTG-5', 'JALORE', 'Asha Rawat', ASHA, 'Om Prakash', 'Chief Block Education Officer/BEO', 'Report Submission', '2026-11-20', '2026-12-10']],
  'Cancelled Meetings': [['Meeting ID'], P[3].slice()] };
function sheet(rows) {
  return { getDataRange: () => ({ getValues: () => rows.map(r => r.slice()) }), getLastRow: () => rows.length,
           getRange: (r, c) => ({ getValue: () => (rows[r - 1] || [])[c - 1], getValues: () => rows.slice(r - 1).map(x => [x[c - 1]]) }) };
}
const ctx = {
  console, Logger: { log: noop }, Session: { getScriptTimeZone: () => 'Asia/Kolkata' },
  Utilities: { formatDate: (d) => String(d), sleep: noop },
  CacheService: { getScriptCache: () => ({ get: (k) => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; }, remove: (k) => { delete cache[k]; },
    removeAll: (ks) => ks.forEach(k => delete cache[k]), putAll: (o) => Object.assign(cache, o),
    getAll: (ks) => { const o = {}; ks.forEach(k => { if (k in cache) o[k] = cache[k]; }); return o; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); },
    getProperties: () => Object.assign({}, props), setProperties: (o) => Object.assign(props, o), deleteProperty: (k) => { delete props[k]; } }) },
  SpreadsheetApp: { openById: () => ({ getSheetByName: (n) => sheets[n] ? sheet(sheets[n]) : null }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: noop }) }
};
vm.createContext(ctx);
vm.runInContext(src, ctx, { filename: 'Code.gs' });

// The drill-down code and the helpers it uses, as they are in report.html.
function fnSrc(name) {
  const at = page.indexOf('function ' + name + '(');
  if (at < 0) throw new Error(name + ' not found in report.html');
  let i = page.indexOf('{', at), depth = 0;
  for (; i < page.length; i++) { if (page[i] === '{') depth++; else if (page[i] === '}' && --depth === 0) break; }
  return page.slice(at, i + 1);
}
const logic = /\/\* DRILL LOGIC START \*\/([\s\S]*?)\/\* DRILL LOGIC END \*\//.exec(page);
if (!logic) throw new Error('DRILL LOGIC markers not found in report.html');
const pg = {};
vm.createContext(pg);
vm.runInContext("var _MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];\n" +
  ['distLabel', 'monthKey', 'dateVal'].map(fnSrc).join('\n') + '\n' + logic[1], pg, { filename: 'report.html drill' });

let fails = 0;
const ok = (label, cond, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + label + (cond ? '' : '   ' + (extra || ''))); if (!cond) fails++; };

const stats = ctx.getDashboardStats(RAJAT, true, '', null);
const rep = ctx.getReportData();
ok('stats and report data answer', stats.success && rep.success, JSON.stringify(stats).slice(0, 200) + ' / ' + JSON.stringify(rep).slice(0, 200));
const M = rep.meetings;
const st = (kind, val, path) => ({ def: pg.ddDef(kind, val), path: path || [] });
const n = (kind, val, path) => pg.ddRows(st(kind, val, path), M).length;

// every number on the Overview equals the list it opens
const t = stats.totals;
ok('the test user\'s meeting is in neither', t.total === 8 && M.length === 8 && !M.some(m => m.meetingId === 'MTG-9'), t.total + ' / ' + M.length);
ok('Total Planned = All meetings list', n('all') === t.total, n('all') + ' vs ' + t.total);
ok('Conducted = its list', n('conducted') === t.conducted && t.conducted === 4, n('conducted') + ' vs ' + t.conducted);
ok('Pending (planned + follow-up + postponed) = its list', n('pending') === t.planned + t.postponed && n('pending') === 3, n('pending') + ' vs ' + (t.planned + t.postponed));
ok('Cancelled = its list', n('cancelled') === t.cancelled && t.cancelled === 1);
const officers = pg.ddGroups('officer', pg.ddRows(st('staff'), M));
ok('Active Staff = officers in its list', officers.length === stats.activeEmployees && stats.activeEmployees === 3, officers.map(g => g.name).join() + ' vs ' + stats.activeEmployees);
ok('Group Sessions = its list (old "Joint Visit" counts as group)', n('group') === stats.dtfSessions && stats.dtfSessions === 2, n('group') + ' vs ' + stats.dtfSessions);
ok('MoM Prepared = its list', n('mom') === stats.momReady && stats.momReady === 3, n('mom') + ' vs ' + stats.momReady);
stats.monthTrend.forEach(x => ok('month ' + x.month + ' = its list', n('month', x.month) === x.count, n('month', x.month) + ' vs ' + x.count));
ok('a meeting is counted in the month it was held (planned 30 Nov, held 2 Dec)',
   JSON.stringify(stats.monthTrend.map(x => x.month + ':' + x.count).sort()) === JSON.stringify(['Dec 2026:1', 'Nov 2026:2', 'Oct 2026:1']), JSON.stringify(stats.monthTrend));
stats.districts.filter(d => d.name).forEach(d => ok('district ' + d.name + ' = its list', n('district', d.name) === d.total, n('district', d.name) + ' vs ' + d.total));
stats.byPurpose.forEach(x => ok('purpose ' + x.name + ' = its list', n('purpose', x.name) === x.count, n('purpose', x.name) + ' vs ' + x.count));
stats.byDepartment.forEach(x => ok('department ' + x.name + ' = its list', n('dept', x.name) === x.total, n('dept', x.name) + ' vs ' + x.total));
stats.byType.forEach(x => ok('type ' + x.name + ' = its list', n('type', x.name) === x.count, n('type', x.name) + ' vs ' + x.count));
const pp = M.find(m => m.meetingId === 'MTG-5');
ok('a postponed meeting keeps its type and block from the plan row', pp.status === 'Postponed' && pp.meetingType === 'One-on-One' && pp.stakeholderBlock === 'SAYLA', JSON.stringify(pp));

// how a list opens up
const all = st('all');
let nx = pg.ddNext(all, pg.ddRows(all, M));
ok('All meetings opens by district first, largest first, State level named', nx.dim === 'district' && nx.groups.map(g => g.name + ':' + g.n).join() === 'Barmer:4,Jalore:3,State:1', JSON.stringify(nx));
const barmer = st('all', '', [{ dim: 'district', val: 'Barmer' }]);
nx = pg.ddNext(barmer, pg.ddRows(barmer, M));
ok('...then Barmer by block', nx.dim === 'block' && nx.groups.map(g => g.name + ':' + g.n + '/' + g.done).join() === 'BAITU:2/2,CHOHTAN:2/0', JSON.stringify(nx));
const baitu = st('all', '', [{ dim: 'district', val: 'Barmer' }, { dim: 'block', val: 'BAITU' }]);
ok('...then the meetings, with nothing more to open', pg.ddRows(baitu, M).length === 2 && pg.ddNext(baitu, pg.ddRows(baitu, M)) === null);
const grp = st('group');
nx = pg.ddNext(grp, pg.ddRows(grp, M));
ok('a level of one is passed over: group sessions are in two districts, one block each', nx.dim === 'district' && nx.groups.length === 2);
const grpJ = st('group', '', [{ dim: 'district', val: 'Jalore' }]);
ok('...so inside Jalore there is nothing more to open', pg.ddNext(grpJ, pg.ddRows(grpJ, M)) === null);
const dist = st('district', 'Barmer');
nx = pg.ddNext(dist, pg.ddRows(dist, M));
ok('a district row opens straight by block, matched whatever the case', nx.dim === 'block' && pg.ddRows(dist, M).length === 4 && n('district', 'BARMER') === 4);
const staff = st('staff');
nx = pg.ddNext(staff, pg.ddRows(staff, M));
ok('Active Staff opens by officer, conducted only', nx.dim === 'officer' && nx.groups.map(g => g.name + ':' + g.n).join() === 'Seema Pankaj:2,Asha Rawat:1,Rajat Sharma:1', JSON.stringify(nx.groups));

const byBlock = pg.ddGroups('block', pg.ddRows(st('conducted'), M));
ok('blocks are the officer\'s, as District Reports counts them; no block recorded goes last', byBlock.map(g => g.name + ':' + g.n).join() === 'BAITU:2,SAYLA:1,No block (district level):1', JSON.stringify(byBlock));

// the district a list is about, for the link to its full report
ok('district row: that district', pg.ddOneDistrict(dist, pg.ddRows(dist, M)) === 'Barmer');
ok('a list in one district: that district', pg.ddOneDistrict(barmer, pg.ddRows(barmer, M)) === 'BARMER');
ok('a list across districts: none', pg.ddOneDistrict(all, pg.ddRows(all, M)) === '');
const nov = st('month', 'Nov 2026');
ok('a list with a State level meeting in it: none', pg.ddOneDistrict(nov, pg.ddRows(nov, M)) === '', pg.ddOneDistrict(nov, pg.ddRows(nov, M)));
ok('latest first', pg.ddRows(all, M).sort(pg.ddByDate)[0].meetingId === 'MTG-5' && pg.ddRows(all, M).sort(pg.ddByDate).slice(-1)[0].meetingId === 'MTG-1');
ok('an unknown kind opens nothing', pg.ddDef('nothing') === null);

// the page wires every Overview number to it
['all', 'conducted', 'pending', 'cancelled', 'staff', 'group', 'mom'].forEach(k =>
  ok('Overview card "' + k + '" is wired', page.indexOf("dd:'" + k + "'") !== -1));
['month', 'district', 'purpose', 'dept', 'type'].forEach(k =>
  ok('Overview rows "' + k + '" are wired', page.indexOf("ddAttr('" + k + "'") !== -1));

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
