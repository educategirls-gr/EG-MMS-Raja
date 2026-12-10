// ------------------------------------------------------------
//  DROPDOWN DATA - Post (Officials sheet) + Meeting Purpose (sheet)
// ------------------------------------------------------------
// The same name typed twice in a list sheet would show twice in the dropdown.
// The sheet is left as the team wrote it; the copy keeps the first one.
function uniqList_(list) {
  var seen = {}, out = [];
  list.forEach(function(v) { var k = v.toLowerCase(); if (!seen[k]) { seen[k] = 1; out.push(v); } });
  return out;
}
// ── Meeting purposes, with a copy that does not depend on Sheets ─────────
var PURPOSES_KEY = 'PURPOSES_MIRROR';

function purposesRead_() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('EG_PURPOSES');
  if (cached) { try { return JSON.parse(cached); } catch (e) {} }

  var copy = null;
  try { copy = JSON.parse(PropertiesService.getScriptProperties().getProperty(PURPOSES_KEY) || 'null'); } catch (e2) {}
  if (copy && copy.length) {
    try { cache.put('EG_PURPOSES', JSON.stringify(copy), 600); } catch (e3) {}
    return copy;
  }

  var list = purposesReadFromSheet_();
  if (!list) return [];                    // Sheets will not answer and there is no copy yet
  purposesWrite_(list);
  return list;
}

function purposesReadFromSheet_() {
  try {
    var ws = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName('Meeting Purpose');
    if (!ws) return null;
    var d = ws.getDataRange().getValues(), out = [];
    for (var i = 1; i < d.length; i++) { if (d[i][0]) out.push(d[i][0].toString().trim()); }
    return uniqList_(out);
  } catch (e) { return null; }
}

function purposesWrite_(list) {
  try {
    PropertiesService.getScriptProperties().setProperty(PURPOSES_KEY, JSON.stringify(list));
    CacheService.getScriptCache().put('EG_PURPOSES', JSON.stringify(list), 600);
    return list.length;
  } catch (e) { return 0; }
}

// Editor helper: refresh the purpose copy from the Sheet. calendarJob does this
// hourly; run it yourself after editing the Meeting Purpose sheet.
function PURPOSE_refresh() {
  var list = purposesReadFromSheet_();
  if (!list) { Logger.log('Could not read the Meeting Purpose sheet - Sheets is not answering. Try again in a minute.'); return 0; }
  purposesWrite_(list);
  Logger.log('Purpose copy refreshed: ' + list.length + ' purposes.' + String.fromCharCode(10) + list.join(', '));
  return list.length;
}

// Editor helper for the case this was written in: Sheets is refusing the
// document, so the copy cannot be taken from it. This puts the purposes people
// have actually been choosing all year into the copy, so the form works tonight.
// The hourly refresh replaces it with the real sheet the moment Sheets answers.
function PURPOSE_seedFallback() {
  var list = ['Enrollment','Learning','Introductory Meeting','MPR Submission','Review Meeting',
              'School Liasioning','Courtesy Meeting','Retention','DTF','Feedback letter',
              'Invitation','Task Force Meeting'];
  purposesWrite_(list);
  Logger.log('Seeded ' + list.length + ' purposes as a stand-in:' + String.fromCharCode(10) + list.join(', ') +
             String.fromCharCode(10) + 'The real sheet replaces this automatically once Sheets answers.');
  return list.length;
}

// ── Official posts, read from the Officials tab the same way ────────────
// UP wrote its posts into this file. Rajasthan keeps them in the Officials
// tab, column A, one post per row under a header, so the team can change
// the list without a deploy. The copy in Script Properties is there for
// the same reason as the purposes copy: a plan form whose Post dropdown is
// empty because Sheets stopped answering cannot be filled at all.
var POSTS_KEY = 'POSTS_MIRROR';

function postsRead_() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('EG_POSTS');
  if (cached) { try { return JSON.parse(cached); } catch (e) {} }

  var copy = null;
  try { copy = JSON.parse(PropertiesService.getScriptProperties().getProperty(POSTS_KEY) || 'null'); } catch (e2) {}
  if (copy && copy.length) {
    try { cache.put('EG_POSTS', JSON.stringify(copy), 600); } catch (e3) {}
    return copy;
  }

  var list = postsReadFromSheet_();
  if (!list) return [];                    // Sheets will not answer and there is no copy yet
  postsWrite_(list);
  return list;
}

function postsReadFromSheet_() {
  try {
    var ws = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName('Officials');
    if (!ws) return null;
    var d = ws.getDataRange().getValues(), out = [];
    for (var i = 1; i < d.length; i++) { if (d[i][0]) out.push(d[i][0].toString().trim()); }
    return uniqList_(out);
  } catch (e) { return null; }
}

function postsWrite_(list) {
  try {
    PropertiesService.getScriptProperties().setProperty(POSTS_KEY, JSON.stringify(list));
    CacheService.getScriptCache().put('EG_POSTS', JSON.stringify(list), 600);
    return list.length;
  } catch (e) { return 0; }
}

// Departments (Stakeholder Type), the same way: the "Stakeholder Type" tab,
// column A under its header, with a copy in Script Properties.
var DEPTS_KEY = 'DEPTS_MIRROR';
function deptsRead_() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('EG_DEPTS');
  if (cached) { try { return JSON.parse(cached); } catch (e) {} }
  var copy = null;
  try { copy = JSON.parse(PropertiesService.getScriptProperties().getProperty(DEPTS_KEY) || 'null'); } catch (e2) {}
  if (copy && copy.length) {
    try { cache.put('EG_DEPTS', JSON.stringify(copy), 600); } catch (e3) {}
    return copy;
  }
  var list = deptsReadFromSheet_();
  if (!list) return [];
  deptsWrite_(list);
  return list;
}
function deptsReadFromSheet_() {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var ws = ss.getSheetByName('Stakeholder Type');
    // the tab once had a space at the end of its name; find it either way
    if (!ws) ws = ss.getSheets().filter(function(s) { return s.getName().trim().toLowerCase() === 'stakeholder type'; })[0];
    if (!ws) return null;
    var d = ws.getDataRange().getValues(), out = [];
    for (var i = 1; i < d.length; i++) { if (d[i][0]) out.push(d[i][0].toString().trim()); }
    return uniqList_(out);
  } catch (e) { return null; }
}
function deptsWrite_(list) {
  try {
    PropertiesService.getScriptProperties().setProperty(DEPTS_KEY, JSON.stringify(list));
    CacheService.getScriptCache().put('EG_DEPTS', JSON.stringify(list), 600);
    return list.length;
  } catch (e) { return 0; }
}
// Editor helper: refresh the department copy after editing the Stakeholder Type tab.
function DEPT_refresh() {
  var list = deptsReadFromSheet_();
  if (!list) { Logger.log('Could not read the Stakeholder Type sheet - Sheets is not answering. Try again in a minute.'); return 0; }
  deptsWrite_(list);
  Logger.log('Department copy refreshed: ' + list.length + ' departments.' + String.fromCharCode(10) + list.join(', '));
  return list.length;
}

// Editor helper: refresh the post copy from the Sheet. calendarJob does this
// hourly; run it yourself after editing the Officials sheet.
function POST_refresh() {
  var list = postsReadFromSheet_();
  if (!list) { Logger.log('Could not read the Officials sheet - Sheets is not answering. Try again in a minute.'); return 0; }
  postsWrite_(list);
  Logger.log('Post copy refreshed: ' + list.length + ' posts.' + String.fromCharCode(10) + list.join(', '));
  return list.length;
}

function getDropdownData(email) {
  // Re-verify access on every page load
  if (email && !getEmployeeByEmail(email.trim().toLowerCase())) {
    return { error: 'ACCESS_REVOKED' };
  }

  // Cache, then the copy in Script Properties, and only then the Sheet. When
  // Sheets stopped answering on 17 Sep 2026 this read hung for six minutes and
  // took the whole Plan Meeting form down with it.
  var stakeholders = postsRead_();
  var departments  = deptsRead_();
  var purposes = purposesRead_();

  // Blocks per district, so the plan form can offer the block a block-level
  // official actually sits in. Built from the sign-in copy rather than by
  // reopening the employee sheet.
  // The copy already carries each person's district and block, and an empty
  // block list only means the optional block dropdown has nothing to offer.
  // Every block of every district, from the official record (12 Oct 2026).
  // It used to be only the blocks EG staff were posted in, so an official in
  // any other block could not be recorded. A page still holding an older
  // spelling of a district (BALOTARA, JALOR) finds the blocks under it too.
  var blocksByDistrict = {};
  Object.keys(RJ_DISTRICT_BLOCKS).forEach(function(d) { blocksByDistrict[d] = RJ_DISTRICT_BLOCKS[d].slice(); });
  Object.keys(DISTRICT_ALIASES).forEach(function(old) {
    var off = officialDistrict_(old);
    if (RJ_DISTRICT_BLOCKS[off]) blocksByDistrict[old] = RJ_DISTRICT_BLOCKS[off].slice();
  });

  // When this office, and this person, were last met and about what. It rides
  // along with the form rather than being fetched when a post is picked: the
  // front door costs 3 to 17 seconds even for a request that runs no code, and
  // this has to appear while someone is still filling the form in.
  // One record per district + post + person, holding only the most recent
  // meeting, which keeps the whole state to a few hundred lines. Wrapped,
  // because a plan form that cannot be filled is far worse than one with no
  // history line, which is the lesson of 17 Sep.
  var metBefore = [];
  try {
    var _cd = sheetRows_(CONDUCTED_SHEET) || [];
    var _seen = {};
    for (var _i = 1; _i < _cd.length; _i++) {
      if (!_cd[_i][0]) continue;
      var _nm = (_cd[_i][9]  || '').toString().trim();
      var _pt = (_cd[_i][10] || '').toString().trim();
      if (!_nm && !_pt) continue;
      var _dt = _cd[_i][13];
      var _ts = (_dt instanceof Date) ? _dt.getTime() : Date.parse(_dt);
      // The whole line is "last met on <date>", so a row without one has
      // nothing to contribute and would render an empty date.
      if (!_ts || isNaN(_ts)) continue;
      var _key = normDist_((_cd[_i][1] || '').toString()) + '|' +
                 _prepNorm_(_pt) + '|' + _prepNorm_(_nm);
      var _prev = _seen[_key];
      if (_prev && _prev.ts >= _ts) continue;
      var _rec = { dist: (_cd[_i][1] || '').toString(), post: _pt, name: _nm,
                   block: (_cd[_i][COL_CON_SKBLOCK - 1] || '').toString(),
                   purpose: (_cd[_i][11] || '').toString(),
                   date: fmtDateVal(_dt), ts: _ts };
      if (_prev) { for (var _f in _rec) _prev[_f] = _rec[_f]; }
      else { _seen[_key] = _rec; metBefore.push(_rec); }
    }
    metBefore.sort(function(a, b){ return b.ts - a.ts; });
    if (metBefore.length > 600) metBefore.length = 600;
  } catch (mbe) { metBefore = []; }

  // Shows the Staff Manage menu item to the people allowed it (the server checks again on every staff action).
  var canManageStaff = false, canManageLists = false;
  try { canManageStaff = isStaffAdmin_(email); } catch (sae) {}
  // The Lists tab of the Admin page (10 Dec 2026): owners only for now, see listsAllowed_.
  try { canManageLists = listsAllowed_(email); } catch (lae) {}
  return { stakeholders: stakeholders, purposes: purposes, departments: departments,
           blocksByDistrict: blocksByDistrict, metBefore: metBefore, canManageStaff: canManageStaff,
           canManageLists: canManageLists };
}

