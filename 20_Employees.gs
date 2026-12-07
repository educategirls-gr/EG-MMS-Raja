// ── Employee master, with a copy that does not depend on Sheets ──────────
// Signing in has to know who you are, which meant opening the employee sheet.
// On the evening of 17 Sep 2026 the Sheets service began timing out on this
// document, every OTP request hung for its full six minutes, and nobody could
// sign in at all. A trimmed copy of the master now lives in Script Properties,
// which has nothing to do with Sheets, and the sign-in path reads that. The
// Sheet is opened only to refresh the copy: hourly from calendarJob, and on
// demand from EMP_refreshMirror(). Run that after adding or changing anyone.
var EMP_MIRROR_N     = 'EMP_MIRROR_N';
var EMP_MIRROR_AT    = 'EMP_MIRROR_AT';
var EMP_MIRROR_CHUNK = 8000;            // Script Properties hold 9KB per value

function empMirrorWrite_(map) {
  try {
    var s = JSON.stringify(map), out = {}, parts = 0;
    for (var i = 0; i < s.length; i += EMP_MIRROR_CHUNK) {
      out['EMP_MIRROR_' + parts] = s.slice(i, i + EMP_MIRROR_CHUNK);
      parts++;
    }
    out[EMP_MIRROR_N]  = String(parts);
    out[EMP_MIRROR_AT] = new Date().toISOString();
    PropertiesService.getScriptProperties().setProperties(out);
    return parts;
  } catch (e) { return 0; }
}

function empMirrorRead_() {
  try {
    var all = PropertiesService.getScriptProperties().getProperties();
    var n = parseInt(all[EMP_MIRROR_N], 10);
    if (!n) return null;
    var s = '';
    for (var i = 0; i < n; i++) {
      if (all['EMP_MIRROR_' + i] == null) return null;   // a half written copy is no copy
      s += all['EMP_MIRROR_' + i];
    }
    return JSON.parse(s);
  } catch (e) { return null; }
}

// The one place that opens the employee sheet. Returns null when Sheets will not
// answer, so callers can fall back instead of treating an outage as "no staff".
function empReadFromSheet_() {
  if (sheetBreakerTripped_()) return null;
  try {
    var sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(EMPLOYEE_SHEET);
    if (!sheet) return null;
    var data = sheet.getDataRange().getValues(), map = {};
    for (var i = 1; i < data.length; i++) {
      var em = data[i][4] ? data[i][4].toString().trim().toLowerCase() : '';
      if (!em) continue;
      var primaryDist = (data[i][0] || '').toString().trim();
      // Col H = "Additional Districts", extra charge, comma or semicolon separated
      var districts = [primaryDist];
      (data[i][7] || '').toString().split(/[,;]/).forEach(function(x) {
        var d = x.toString().trim();
        if (d && districts.map(function(z){ return z.toLowerCase(); }).indexOf(d.toLowerCase()) === -1) districts.push(d);
      });
      map[em] = {
        district:    primaryDist,
        districts:   districts,
        block:       (data[i][1] || '').toString().trim(),
        name:        (data[i][2] || '').toString().trim(),
        designation: (data[i][3] || '').toString().trim(),
        email:       (data[i][4] || '').toString().trim(),
        role:        normalizeRole_(data[i][5]),
        zone:        (data[i][6] || '').toString().trim()
      };
    }
    return map;
  } catch (e) { sheetBreakerTrip_(); return null; }
}

// Editor helper: take a fresh copy of the employee master. One attempt only,
// because a Sheets timeout eats the whole six minutes an execution is allowed.
// If it says the service will not answer, just run it again in a minute.
function EMP_refreshMirror() {
  var map = empReadFromSheet_();
  if (!map) {
    Logger.log('Could not read the employee sheet - the Sheets service is not answering. Run this again in a minute.');
    return 0;
  }
  var people = 0;
  for (var k in map) people++;
  var chunks = empMirrorWrite_(map);
  Logger.log('Employee copy refreshed: ' + people + ' people, ' + chunks + ' chunk(s). Sign-in no longer needs the Sheet.');
  return people;
}

// Editor helper: run this after adding or changing anyone in Employee_DB by
// hand, and they can sign in straight away. EMP_refreshMirror alone is not
// enough when the person tried to sign in before being added: the "not
// registered" answer is cached for 30 minutes. This takes a fresh copy and
// then clears every cache (that answer included). If the sheet will not
// answer, nothing is cleared, so the answers already cached keep working.
function EMP_refreshNow() {
  var people = EMP_refreshMirror();
  if (!people) {
    Logger.log('Nothing cleared: the employee sheet did not answer. Run EMP_refreshNow again in a minute.');
    return 0;
  }
  CACHE_clearAll();
  Logger.log('Done: ' + people + ' people in the sign-in copy and every cache cleared. Anyone just added can sign in now.');
  return people;
}

// ── Adding staff without the editor (26 Nov 2026) ─────────────────────────
// The claude.ai Sheets connector cannot open this sheet, so when the team asks
// for someone to be added, the person goes in EMP_ADD and the code is pushed.
// The hourly jobs run as the owner and, on their next run, append the row to
// Employee_DB (columns A-F), refresh the sign-in copy and clear the caches, so
// a "not registered" answer cached from an earlier try is forgotten. Each
// email is done once (Script Property EMP_ADDED), and an email already in the
// sheet is never added a second time. EMP_add_now() does it from the editor.
var EMP_ADD = [
  { district: 'SIROHI', block: 'SHEOGANJ, PINDWARA', name: 'Bheraram Meghwal', designation: 'Program Coordinator',
    email: 'bheraram.meghwal@educategirls.ngo', role: 'Field' },  // access request, 26 Nov 2026
  { district: 'BALOTRA', block: 'SIWANA', name: 'Mamta Kumari Mali', designation: 'Program Coordinator',
    email: 'mamta.mali@educategirls.ngo', role: 'Field' }         // access request, 27 Nov 2026
];
function empAddPending_() {
  if (!EMP_ADD.length) return 0;
  var props = PropertiesService.getScriptProperties(), done = {};
  try { done = JSON.parse(props.getProperty('EMP_ADDED') || '{}') || {}; } catch (e) { done = {}; }
  var todo = EMP_ADD.filter(function(p) {
    var em = (p && p.email || '').toString().trim().toLowerCase();
    return em && !done[em];
  });
  if (!todo.length) return 0;
  var added = withScriptLock_(function() {
    var sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(EMPLOYEE_SHEET);
    if (!sheet) return null;
    var have = {}, n = 0;
    sheet.getDataRange().getValues().forEach(function(r, i) {
      if (i) have[(r[4] || '').toString().trim().toLowerCase()] = 1;
    });
    todo.forEach(function(p) {
      var email = p.email.toString().trim(), em = email.toLowerCase();
      if (have[em]) { done[em] = { at: new Date().toISOString(), already: true }; return; }
      sheet.appendRow([p.district, p.block, p.name, p.designation, email, p.role]);
      have[em] = 1; n++;
      done[em] = { at: new Date().toISOString(), row: sheet.getLastRow() };
    });
    return n;
  });
  if (added === null || added === undefined) return 0;   // tried again on the next run
  props.setProperty('EMP_ADDED', JSON.stringify(done));
  try { EMP_refreshMirror(); } catch (e) {}
  try { CACHE_clearAll(); }    catch (e) {}
  return added;
}
