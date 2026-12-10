// Admin page, Lists tab (10 Dec 2026): the owners edit the plan form's three
// dropdown lists (Posts / Meeting Purpose / Department) from the app. Checks:
// who may (the owners, and whoever an owner makes an Admin from the Staff tab);
// a tab with anything beside column A is not written; only column A is written; add at the end (before "Other"), at the
// top or after an item; move; remove; "Other" stays in Posts; a list is never
// emptied; duplicates, formulas and stale pages are refused; the app's copy
// (Script Property + cache) changes at once; every change is logged and shown
// on the Lists tab only; a repeated reqId changes nothing; GET cannot write.
// REAL server code, the sheet faked.
//   node scripts/tests/admin-lists.test.js
const vm = require('vm');

const noop = () => {}, props = {}, cache = {};
const A = 'alok.mohan@educategirls.ngo', GR = 'gr@educategirls.ngo', R = 'rajat.sharma@educategirls.ngo', S = 'sheetal.arya@educategirls.ngo';
const sheets = {
  Employee_DB: [['District', 'Block', 'Name', 'Designation', 'Email', 'Role', 'Zone', 'Additional Districts'],
    ['', '', 'Alok Mohan', 'Test User', A, 'State', '', ''],
    ['', '', 'Rajat Sharma', 'State Program Manager', R, 'State', '', ''],
    ['SIROHI', 'SIROHI', 'Sheetal Arya', 'Program Coordinator', S, 'Field', '', '']],
  // Column B holds something the app never reads; it must come through untouched.
  Officials: [['Post', 'Level'],
    ['District Collector/District Magistrate', 'District'], ['Additional District Magistrate', 'District'],
    ['District Education Officer', 'District'], ['Teacher', 'School'], ['Other', '']],
  'Meeting Purpose': [['Purpose'], ['Enrollment'], [''], ['Learning'], ['Other']],
  'Stakeholder Type ': [['Type'], ['Education'], ['Health']],   // the trailing space the real tab once had
  'Staff Changes': [['When', 'By', 'Action', 'Email', 'Name', 'Before', 'After', 'Note'],
    ['2026-11-27 12:35', GR, 'Add', 'mamta.mali@educategirls.ngo', 'Mamta Kumari Mali', '', 'BALOTRA | SIWANA | Program Coordinator | Field', '']]
};
let formulaIn = '';   // name of a tab whose column A is (pretend) a formula
const sheet = (name) => { const rows = sheets[name]; return {
  getName: () => name,
  getLastRow: () => rows.length,
  getLastColumn: () => rows.reduce((m, r) => Math.max(m, r.length), 0),
  getDataRange: () => ({ getValues: () => rows.map(r => r.slice()) }),
  getRange: (r, c, nr, nc) => { nr = nr || 1; nc = nc || 1; return {
    getValue: () => (rows[r - 1] || [])[c - 1],
    getValues: () => { const out = []; for (let i = 0; i < nr; i++) { const row = rows[r - 1 + i] || []; const o = []; for (let j = 0; j < nc; j++) o.push(row[c - 1 + j] == null ? '' : row[c - 1 + j]); out.push(o); } return out; },
    getFormulas: () => { const out = []; for (let i = 0; i < nr; i++) { const o = []; for (let j = 0; j < nc; j++) o.push(name === formulaIn && j === 0 && c === 1 ? '=SORT(X:X)' : ''); out.push(o); } return out; },
    setValue: (v) => { rows[r - 1][c - 1] = v; },
    setValues: (vals) => { vals.forEach((vr, i) => { while (rows.length < r + i) rows.push([]); vr.forEach((v, j) => { rows[r - 1 + i][c - 1 + j] = v; }); }); } }; },
  appendRow: (a) => rows.push(a.slice()), deleteRow: (n) => rows.splice(n - 1, 1) }; };
const ss = { getSheetByName: (n) => sheets[n] ? sheet(n) : null, getSheets: () => Object.keys(sheets).map(sheet),
             insertSheet: (n) => { sheets[n] = []; return sheet(n); } };
const ctx = {
  console, Logger: { log: noop },
  SpreadsheetApp: { flush: noop, openById: () => ss },
  LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: noop, releaseLock: noop }) },
  Session: { getScriptTimeZone: () => 'Asia/Kolkata' },
  Utilities: { formatDate: () => '2026-12-10 12:00', sleep: noop, getUuid: () => 'u' },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ setMimeType() { return this; }, text: s }) },
  CacheService: { getScriptCache: () => ({ get: (k) => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; },
    remove: (k) => { delete cache[k]; }, removeAll: (ks) => { ks.forEach(k => { delete cache[k]; }); } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); },
    getProperties: () => Object.assign({}, props), deleteProperty: (k) => { delete props[k]; } }) },
};
vm.createContext(ctx);
require('./gs-source').run(ctx);

let fails = 0;
const ok = (label, cond, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + label + (cond ? '' : '   ' + (extra || ''))); if (!cond) fails++; };
const login = (email, role) => { const t = 'tok-' + email; cache['SESSION_' + t] = JSON.stringify({ email, role, district: '', districts: [''] }); return t; };
const call = (method, action, token, body) => JSON.parse(ctx.apiResponse({ parameter: { action, token },
  postData: body ? { contents: JSON.stringify(body) } : undefined }, method).text);
const tA = login(A, 'State'), tR = login(R, 'State'), tS = login(S, 'Field'), tG = login(GR, 'State');
const colA = (n) => sheets[n].slice(1).map(r => (r[0] == null ? '' : r[0]));
const colB = (n) => sheets[n].map(r => r[1]);
const logRows = () => sheets['Staff Changes'].length;
let req = 0;
const change = (token, body) => call('POST', 'adminListChange', token, Object.assign({ reqId: 'r' + (++req) }, body));

// ── who may ──────────────────────────────────────────────────────────
ok('owners may (Alok and gr@)', ctx.listsAllowed_(A) && ctx.listsAllowed_(' ALOK.MOHAN@educategirls.ngo ') && ctx.listsAllowed_(GR));
ok('Rajat may not yet, though he has the Staff Manage access', !ctx.listsAllowed_(R) && ctx.isStaffAdmin_(R));
ok('a Field officer may not', !ctx.listsAllowed_(S));

// ── the owner chooses who is an Admin (Staff tab, access level) ──────
const level = (token, email, lv) => call('POST', 'staffSetAccess', token, { email, level: lv, reqId: 'lv' + (++req) });
let lv = level(tR, S, 'admin');
ok('Rajat cannot choose the access level of others', lv.message === 'FORBIDDEN' && !('LISTS_ADMINS' in props));
lv = level(tA, R, 'admin');
ok('the owner makes Rajat an Admin', lv.success && lv.changed && /Admin/.test(lv.message) && ctx.listsAllowed_(R) && ctx.isStaffAdmin_(R), JSON.stringify(lv));
ok('...kept in Script Property LISTS_ADMINS, and STAFF_ADMINS still has him', props.LISTS_ADMINS === R && props.STAFF_ADMINS.split(',').indexOf(R) !== -1);
let lg = sheets['Staff Changes'][sheets['Staff Changes'].length - 1];
ok('...logged as Access given, Staff Manage to Admin', lg[2] === 'Access given' && lg[5] === 'Staff Manage access' && lg[6] === 'Admin access (Staff + Lists)', JSON.stringify(lg));
ok('...his dropdown data now says canManageLists', (ctx.getEmployeeByEmail = (e) => ({ email: e }), ctx.getDropdownData(R).canManageLists === true));
ok('...and staffList tells the page who the Admins are', call('GET', 'staffList', tA).listAdmins.join() === R);
ok('choosing Admin again changes nothing', level(tA, R, 'admin').changed === false);
lv = level(tA, R, 'staff');
ok('back to Staff Manage: the Lists go, Staff Manage stays', lv.success && lv.changed && !ctx.listsAllowed_(R) && ctx.isStaffAdmin_(R) && props.LISTS_ADMINS === '');
ok('...logged as Access taken', sheets['Staff Changes'][sheets['Staff Changes'].length - 1][2] === 'Access taken');
level(tA, S, 'admin');
ok('a Field officer made Admin gets both', ctx.isStaffAdmin_(S) && ctx.listsAllowed_(S));
lv = call('POST', 'staffSetAccess', tA, { email: S, on: false, reqId: 'lv' + (++req) });
ok('the older "take access" takes Admin away entirely', lv.changed && !ctx.isStaffAdmin_(S) && !ctx.listsAllowed_(S));
props.LISTS_ADMINS = S;
ok('LISTS_ADMINS alone is not enough (an Admin needs the Staff Manage access too)', !ctx.listsAllowed_(S));
props.LISTS_ADMINS = '';
ok('no one outside the staff list can be made Admin', /not in the staff list/.test(level(tA, 'nobody@educategirls.ngo', 'admin').message));
ok('an unknown level is refused', /Unknown access level/.test(level(tA, R, 'king').message));
ok('the owners cannot be changed', /owner always/.test(level(tA, GR, 'none').message));
const logBefore = sheets['Staff Changes'].length;
sheets['Staff Changes'].splice(1);   // start the log afresh for the list checks below
sheets['Staff Changes'].push(['2026-11-27 12:35', GR, 'Add', 'mamta.mali@educategirls.ngo', 'Mamta Kumari Mali', '', 'BALOTRA | SIWANA | Program Coordinator | Field', '']);
ok('(log reset for the checks below)', logBefore > 2);

ctx.getEmployeeByEmail = (e) => ({ email: e });
const ddA = ctx.getDropdownData(A), ddR = ctx.getDropdownData(R), ddS = ctx.getDropdownData(S);
ok('dropdown data: canManageLists for Alok only', ddA.canManageLists === true && ddR.canManageLists === false && ddS.canManageLists === false);
ok('...Rajat keeps canManageStaff, so his Staff Manage is unchanged', ddR.canManageStaff === true && ddS.canManageStaff === false);

// ── reading ──────────────────────────────────────────────────────────
// Officials has something in column B: it is not written at all.
let get = call('GET', 'adminLists', tA);
ok('a tab with more beside column A is shown but not changeable, with the reason', /column B onwards/.test(get.lists.posts.error) && !get.lists.purposes.error, get.lists.posts.error);
const offSnap = JSON.stringify(sheets.Officials);
let rb = change(tA, { list: 'posts', op: 'add', text: 'Police' });
ok('...and a change to it is refused, the tab untouched', !rb.success && /column B onwards/.test(rb.message) && JSON.stringify(sheets.Officials) === offSnap);
sheets.Officials.forEach((row, i) => { if (i > 0 && row.length > 1) row[1] = ''; });   // the team clears column B (the header may stay)
get = call('GET', 'adminLists', tA);
ok('with column B cleared (header left), Posts can be changed', !get.lists.posts.error, get.lists.posts.error);
ok('the owner gets the three lists', get.success && get.order.join() === 'posts,purposes,depts', JSON.stringify(get).slice(0, 200));
ok('Posts come from the Officials tab, in sheet order', get.lists.posts.items.join('|') === 'District Collector/District Magistrate|Additional District Magistrate|District Education Officer|Teacher|Other');
ok('blank rows are skipped', get.lists.purposes.items.join('|') === 'Enrollment|Learning|Other');
ok('the Stakeholder Type tab is found despite the space at the end of its name', get.lists.depts.items.join('|') === 'Education|Health' && !get.lists.depts.error);
ok('the old staff log is not shown on the Lists tab', get.log.length === 0);
ok('Rajat is refused (back to Staff Manage only)', call('GET', 'adminLists', tR).message === 'FORBIDDEN');
ok('a Field officer is refused', call('GET', 'adminLists', tS).message === 'FORBIDDEN');
const before = logRows();
ok('Rajat cannot change a list either', change(tR, { list: 'posts', op: 'add', text: 'X' }).message === 'FORBIDDEN' && logRows() === before);
ok('a change sent as GET changes nothing', !call('GET', 'adminListChange', tA, null).success && colA('Officials').length === 5);

// ── add ──────────────────────────────────────────────────────────────
const b0 = colB('Officials').join('|');   // header 'Level' and blanks
let r = change(tA, { list: 'posts', op: 'add', text: '  Chief District   Education Officer (CDEO) ' });
ok('add at the end goes just before "Other", spaces tidied', r.success && r.changed &&
   colA('Officials').join('|') === 'District Collector/District Magistrate|Additional District Magistrate|District Education Officer|Teacher|Chief District Education Officer (CDEO)|Other', JSON.stringify(r));
ok('column B is moved by nothing but its own rows staying put', colB('Officials').slice(0, 5).join('|') === b0.split('|').slice(0, 5).join('|'));
ok("the app's copy changes at once (Script Property and cache)", JSON.parse(props.POSTS_MIRROR).indexOf('Chief District Education Officer (CDEO)') === 4 &&
   JSON.parse(cache.EG_POSTS).length === 6);
ok('...so the plan form gets it at its next load', ctx.getDropdownData(A).stakeholders.indexOf('Chief District Education Officer (CDEO)') === 4);
const last = sheets['Staff Changes'][logRows() - 1];
ok('logged as List: add, by Alok, under Posts', last[1] === A && last[2] === 'List: add' && last[4] === 'Posts' && last[6] === 'Chief District Education Officer (CDEO)', JSON.stringify(last));
let n = logRows();
r = change(tA, { list: 'posts', op: 'add', text: 'chief district education officer (cdeo)' });
ok('the same words in other case are not added twice', r.success && r.changed === false && colA('Officials').length === 6 && logRows() === n);
['=HYPERLINK("x")', '+91', '-x', '@x', '', '   ', 'x'.repeat(101)].forEach(function(t) {
  const rr = change(tA, { list: 'posts', op: 'add', text: t });
  ok('refused: ' + JSON.stringify(t.length > 20 ? t.slice(0, 8) + '...' : t), !rr.success && colA('Officials').length === 6, JSON.stringify(rr));
});
r = change(tA, { list: 'posts', op: 'add', text: 'Block Development Officer', after: 1, expect: 'Teacher' });
ok('add after an item is refused when the page saw a different item there', !r.success && /changed since/.test(r.message) && colA('Officials').length === 6);
r = change(tA, { list: 'posts', op: 'add', text: 'Block Development Officer', after: 1, expect: 'Additional District Magistrate' });
ok('add after an item goes right after it', r.success && colA('Officials')[2] === 'Block Development Officer');
r = change(tA, { list: 'depts', op: 'add', text: 'Women & Child', after: -1 });
ok('add at the top', r.success && colA('Stakeholder Type ').join('|') === 'Women & Child|Education|Health');

// ── repeat ───────────────────────────────────────────────────────────
n = logRows();
const once = call('POST', 'adminListChange', tA, { reqId: 'same-1', list: 'depts', op: 'add', text: 'Revenue' });
const twice = call('POST', 'adminListChange', tA, { reqId: 'same-1', list: 'depts', op: 'add', text: 'Revenue' });
ok('a repeated reqId gets the first answer and adds nothing more', once.success && JSON.stringify(once) === JSON.stringify(twice) &&
   colA('Stakeholder Type ').filter(x => x === 'Revenue').length === 1 && logRows() === n + 1);

// ── move ─────────────────────────────────────────────────────────────
r = change(tA, { list: 'depts', op: 'down', at: 0, expect: 'Women & Child' });
ok('move down swaps with the next item', r.success && colA('Stakeholder Type ').join('|') === 'Education|Women & Child|Health|Revenue');
r = change(tA, { list: 'depts', op: 'up', at: 0, expect: 'Education' });
ok('move up at the top changes nothing', r.success && r.changed === false && colA('Stakeholder Type ')[0] === 'Education');
r = change(tA, { list: 'depts', op: 'up', at: 2, expect: 'Revenue' });
ok('a move is refused when the page saw a different item there', !r.success && colA('Stakeholder Type ').join('|') === 'Education|Women & Child|Health|Revenue');
ok('the department copy follows', JSON.parse(props.DEPTS_MIRROR).join('|') === 'Education|Women & Child|Health|Revenue');

// ── remove ───────────────────────────────────────────────────────────
const posts = colA('Officials'), oi = posts.indexOf('Other');
r = change(tA, { list: 'posts', op: 'remove', at: oi, expect: 'Other' });
ok('"Other" cannot be removed from Posts', !r.success && /Other/.test(r.message) && colA('Officials').indexOf('Other') !== -1);
r = change(tA, { list: 'posts', op: 'remove', at: 3, expect: 'Teacher' });
ok('remove is refused when the page saw a different item there', !r.success && colA('Officials').indexOf('Teacher') !== -1);
const ti = colA('Officials').indexOf('Teacher');
r = change(tA, { list: 'posts', op: 'remove', at: ti, expect: 'Teacher' });
ok('remove takes the item out of column A', r.success && colA('Officials').indexOf('Teacher') === -1 && /keep it/.test(r.message));
ok('...and out of the copy', JSON.parse(props.POSTS_MIRROR).indexOf('Teacher') === -1);
ok('...the tab keeps its rows (the last one blanked, none deleted)', sheets.Officials.length === 8 && colA('Officials')[6] === '');
const lr = sheets['Staff Changes'][logRows() - 1];
ok('logged as List: remove with the words it had', lr[2] === 'List: remove' && lr[5] === 'Teacher' && lr[4] === 'Posts');
r = change(tA, { list: 'purposes', op: 'remove', at: 2, expect: 'Other' });
ok('"Other" may go from Meeting Purpose (the form adds its own)', r.success && colA('Meeting Purpose').join('|') === 'Enrollment|Learning||');
ok('...and the blank row in the middle closed up', JSON.parse(props.PURPOSES_MIRROR).join('|') === 'Enrollment|Learning');
change(tA, { list: 'purposes', op: 'remove', at: 1, expect: 'Learning' });
r = change(tA, { list: 'purposes', op: 'remove', at: 0, expect: 'Enrollment' });
ok('the last item cannot be removed (a list is never emptied)', !r.success && colA('Meeting Purpose')[0] === 'Enrollment');

// ── a list made by a formula is left alone ───────────────────────────
formulaIn = 'Stakeholder Type ';
const g2 = call('GET', 'adminLists', tA);
ok('a formula list shows why it cannot be changed here', /formula/.test(g2.lists.depts.error) && !g2.lists.posts.error);
r = change(tA, { list: 'depts', op: 'add', text: 'Police' });
ok('...and is not written', !r.success && colA('Stakeholder Type ').indexOf('Police') === -1);
formulaIn = '';

ok('an unknown list or change is refused', !change(tA, { list: 'staff', op: 'add', text: 'x' }).success && !change(tA, { list: 'posts', op: 'rename', at: 0, expect: 'x' }).success);

// ── the logs stay apart ──────────────────────────────────────────────
const g3 = call('GET', 'adminLists', tA), sl = call('GET', 'staffList', tA);
ok('the Lists tab shows the list changes, newest first', g3.log.length >= 8 && g3.log.every(x => /^List:/.test(x[2])) && g3.log[0][2] === 'List: remove');
ok('Staff Manage shows only staff changes (Rajat sees nothing new)', sl.success && sl.log.length === 1 && sl.log[0][2] === 'Add', JSON.stringify(sl.log));

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks pass');
process.exit(fails ? 1 : 0);
