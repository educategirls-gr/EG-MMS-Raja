// ============================================================
//  CACHE HELPERS  (GAS CacheService - script-level, 6 hr max)
// ============================================================
var C_TTL_EMP    = 1800;  // 30 min - employee data (rarely changes)
var C_TTL_LIVE   = 600;   // 10 min - meeting lists, stats, reports. Safe to
                          // hold this long because invalidateUser() below clears
                          // every affected key on save, conduct, postpone,
                          // cancel, delete and Govt MoM upload.
var C_TTL_DROP   = 900;   // 15 min - dropdown / colleague lists

function cGet(key) {
  try {
    var v = CacheService.getScriptCache().get(key);
    return v ? JSON.parse(v) : null;
  } catch(e) { return null; }
}
function cPut(key, data, ttl) {
  try {
    var s = JSON.stringify(data);
    if (s.length < 95000) CacheService.getScriptCache().put(key, s, ttl || C_TTL_LIVE);
  } catch(e) {}
}
function cDel() {
  var keys = Array.prototype.slice.call(arguments);
  try { CacheService.getScriptCache().removeAll(keys); } catch(e) {}
}
// ── Not letting one stuck document take the day down ────────────────────
// On the night of 17 Sep 2026 the sheet stopped answering, and every request
// that touched it sat there for the full six minutes Apps Script allows before
// giving up. Sixty of those is the entire daily runtime allowance, so the
// failure fed itself: the more people tried, the less was left for anyone.
//
// The first failure now trips a breaker for five minutes. While it is tripped
// nothing even attempts the document: requests come back in milliseconds
// saying so. The flag is simply a cache entry with a five minute life, so it
// clears itself, and the first request after that tries for real. If the
// document is still stuck that one request pays the six minutes and trips it
// again, which is one hang every five minutes instead of all of them.
//
// Signing in and the open portal are untouched by this, because neither reads
// the document: one reads Script Properties, the other a published file.
var SHEET_TRIP_KEY  = 'SHEET_TRIPPED';
var SHEET_TRIP_SECS = 300;
var SHEET_MISS_KEY  = 'SHEET_MISSES';
var SHEET_MISS_BEFORE_TRIP = 2;
var SHEET_MISS_WINDOW      = 120;
var SHEET_BUSY_MSG  = 'The meetings sheet is not responding at the moment. Nothing was lost. Please try again in a few minutes.';

function sheetBreakerTripped_() {
  try { return CacheService.getScriptCache().get(SHEET_TRIP_KEY) === '1'; }
  catch (e) { return false; }
}
// Two failures, not one. Sheets throws the occasional one-off that clears
// itself, and tripping on that would stop everybody's meetings for five minutes
// over nothing: a cure worse than the illness. Two in a row inside two minutes
// is a pattern rather than a blip. It costs one more slow request before the
// protection starts, which against six hours of lost runtime is nothing.
function sheetBreakerTrip_() {
  try {
    var cache = CacheService.getScriptCache();
    var misses = parseInt(cache.get(SHEET_MISS_KEY) || '0', 10) + 1;
    if (misses >= SHEET_MISS_BEFORE_TRIP) {
      cache.put(SHEET_TRIP_KEY, '1', SHEET_TRIP_SECS);
      cache.remove(SHEET_MISS_KEY);
    } else {
      cache.put(SHEET_MISS_KEY, String(misses), SHEET_MISS_WINDOW);
    }
  } catch (e) {}
}
function sheetBreakerClear_() {
  // A good read clears the count as well, so two failures an hour apart never
  // add up to a trip.
  try { CacheService.getScriptCache().removeAll([SHEET_TRIP_KEY, SHEET_MISS_KEY]); } catch (e) {}
}

// A request that has already spent a long time must not start another read that
// could cost six more minutes. getReportData opens five sheets; if the first one
// hangs there is no sense attempting the other four.
var REQ_START_MS  = new Date().getTime();
var REQ_BUDGET_MS = 90000;
var IS_WEB_REQUEST = false;   // set by apiResponse; the timed jobs leave it false
function requestBudgetSpent_() {
  return IS_WEB_REQUEST && (new Date().getTime() - REQ_START_MS) > REQ_BUDGET_MS;
}

// Thrown rather than returned, so a caller can never mistake "could not read"
// for "there is nothing there" and show an empty screen as if it were the truth.
function sheetBusy_() { throw new Error(SHEET_BUSY_MSG); }

// Editor helpers, for when someone wants to look or to let people back in early.
function BREAKER_status() {
  var on = sheetBreakerTripped_();
  var misses = 0;
  try { misses = parseInt(CacheService.getScriptCache().get(SHEET_MISS_KEY) || '0', 10); } catch (e) {}
  Logger.log((on ? 'Tripped. The sheet is being left alone; it clears itself within five minutes.'
                 : 'Clear. The sheet is being read normally.') +
             String.fromCharCode(10) + 'Recent failures counted: ' + misses + ' of ' + SHEET_MISS_BEFORE_TRIP);
  return on ? 'tripped' : 'clear';
}
function BREAKER_reset() { sheetBreakerClear_(); Logger.log('Breaker cleared. The next request will try the sheet.'); return 'clear'; }

// ── One read per sheet, shared by everyone ──────────────────────────────
// The caches held each person's finished answer, so fifty people opening My
// Meetings meant the same three sheets were read fifty times over inside ten
// minutes, with the hourly jobs and the half hourly snapshot on top of that.
// The document went under exactly that weight on the night of 17 Sep 2026.
// These hold the sheet itself instead, so fifty people cost one read.
//
// A cache value is capped near 100KB, so a sheet is split across numbered keys
// and fetched back in a single getAll. Chunks are deliberately small in
// characters, because a Devanagari note is three bytes per character and the
// cap is on bytes.
//
// Dates survive the trip: getValues hands back real Date objects, JSON turns
// them into ISO text, and the reviver turns that text back. The pattern is
// strict enough that a note, a name or a meeting id can never be caught by it.
var SHEET_ROWS_TTL   = 600;
var SHEET_ROWS_CHUNK = 30000;
var ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function sheetRowsKey_(name) { return 'rows_' + name.replace(/[^A-Za-z0-9]/g, ''); }

function sheetRowsCached_(name) {
  try {
    var base = sheetRowsKey_(name), cache = CacheService.getScriptCache();
    var n = parseInt(cache.get(base + '_n') || '0', 10);
    if (!n) return null;
    var keys = [];
    for (var i = 0; i < n; i++) keys.push(base + '_' + i);
    var got = cache.getAll(keys), s = '';
    for (var j = 0; j < n; j++) {
      var part = got[base + '_' + j];
      if (part == null) return null;          // one piece gone, treat the lot as gone
      s += part;
    }
    return JSON.parse(s, function(k, v) {
      return (typeof v === 'string' && ISO_DATE_RE.test(v)) ? new Date(v) : v;
    });
  } catch (e) { return null; }
}

function sheetRowsStore_(name, rows) {
  try {
    var base = sheetRowsKey_(name), cache = CacheService.getScriptCache();
    var s = JSON.stringify(rows), parts = {}, n = 0;
    for (var i = 0; i < s.length; i += SHEET_ROWS_CHUNK) {
      parts[base + '_' + n] = s.slice(i, i + SHEET_ROWS_CHUNK);
      n++;
    }
    parts[base + '_n'] = String(n);
    cache.putAll(parts, SHEET_ROWS_TTL);
  } catch (e) { /* too big, or no cache: the sheet is simply read again next time */ }
}

// Everything that used sheet.getDataRange().getValues() on a read path calls
// this instead. Same array of arrays, same order, same types.
function sheetRows_(name) {
  var hit = sheetRowsCached_(name);
  if (hit) return hit;                      // the copy is free, breaker or not
  if (sheetBreakerTripped_()) sheetBusy_();
  if (requestBudgetSpent_())  sheetBusy_();
  try {
    var sh = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(name);
    if (!sh) return null;                   // a missing tab is not a stuck sheet
    var rows = sh.getDataRange().getValues();
    sheetRowsStore_(name, rows);
    sheetBreakerClear_();                   // it answered, so let everyone back in
    return rows;
  } catch (e) {
    sheetBreakerTrip_();
    sheetBusy_();
  }
}

// Called after every write, so nobody is served a copy that predates it.
function sheetRowsDropAll_() {
  try {
    var cache = CacheService.getScriptCache(), keys = [];
    [MEETINGS_SHEET, CONDUCTED_SHEET, POSTPONED_SHEET, CANCELLED_SHEET, EMPLOYEE_SHEET].forEach(function(name) {
      var base = sheetRowsKey_(name);
      var n = parseInt(cache.get(base + '_n') || '0', 10);
      keys.push(base + '_n');
      for (var i = 0; i < n; i++) keys.push(base + '_' + i);
    });
    if (keys.length) cache.removeAll(keys);
  } catch (e) {}
}

// Editor helper: is the shared copy doing its job?
function ROWS_status() {
  var cache = CacheService.getScriptCache(), out = [];
  [MEETINGS_SHEET, CONDUCTED_SHEET, POSTPONED_SHEET, CANCELLED_SHEET, EMPLOYEE_SHEET].forEach(function(name) {
    var n = parseInt(cache.get(sheetRowsKey_(name) + '_n') || '0', 10);
    out.push(name + ': ' + (n ? ('cached in ' + n + ' piece(s)') : 'not cached, next read will fill it'));
  });
  Logger.log(out.join(String.fromCharCode(10)));
  return out.join(' | ');
}

function invalidateUser(email, district) {
  // Dashboard stats are cached per view as 'stats_<email>_<all>_<district>'
  // (getDashboardStats); clearing 'stats_<email>_0' and '_1' never matched
  // one, so totals stayed stale after every save (found 3 Oct 2026). The
  // writer's own views are cleared here, by district below, and the open
  // portal's ('stats__1_', email empty).
  var keys = ['emp_' + email,
       'stats_' + email + '_0_', 'stats_' + email + '_1_', 'stats__0_', 'stats__1_',
       'rep_' + email,
       'mymt_' + email, 'allmymt_' + email,
       'mymtg_' + email, 'planmtg_' + email,
       'stateMtg_all', 'docUrlMap', 'meetingZoneMap', 'reportData'];
  // The district and zone lists are shared, not one person's. Clearing only the
  // writer's own keys meant a meeting they had just filed stayed invisible to
  // their district and zone leads until those caches expired by themselves.
  // The employee is read before the keys go, so that lookup is still served warm.
  try {
    var ds = [];
    var d0 = (district || '').toString().trim();
    if (d0) ds.push(d0);
    var me = getEmployeeByEmail(email);
    if (me) {
      if (me.district) ds.push(me.district.toString().trim());
      (me.districts || []).forEach(function(x) { if (x) ds.push(x.toString().trim()); });
    }
    var seen = {};
    ds.forEach(function(x) {
      var k = x.toLowerCase();
      if (!k || seen[k]) return;
      seen[k] = 1;
      keys.push('distMtg_' + normDist_(x).toLowerCase());   // matches getDistrictAllMeetings
      keys.push('stats_' + email + '_0_' + k, 'stats_' + email + '_1_' + k);
      var z = districtToZone_(x);
      if (z) keys.push('zoneMtg_' + z);     // matches getZoneAllMeetings
    });
  } catch (e) { /* the user's own keys are cleared either way */ }
  cDel.apply(null, keys);
  sheetRowsDropAll_();   // the shared sheet copies too, or a write would stay invisible
}

// Editor helper: run after editing the sheet by hand (deleting test rows,
// fixing a name). The app clears its caches on every save it makes itself,
// but it cannot see an edit made straight in the sheet, so that shows only as
// the caches expire, up to fifteen minutes. This clears every one at once:
// the shared sheet copies, the portal's data, and each person's lists and
// dashboard views. Changes nothing in the sheet.
function CACHE_clearAll() {
  var keys = ['reportData', 'empMaster', 'allEmp', 'stateMtg_all', 'docUrlMap', 'meetingZoneMap', 'stats__0_', 'stats__1_'];
  var dists = allDistrictNames_().map(function(d) { return d.toLowerCase(); });
  dists.forEach(function(d) { var n = normDist_(d).toLowerCase(); keys.push('distMtg_' + n, 'distEmp_' + n); });
  for (var z in ZONE_DISTRICTS) keys.push('zoneMtg_' + z);
  var people = Object.keys(empMirrorRead_() || {});
  people.forEach(function(e) {
    keys.push('emp_' + e, 'rep_' + e, 'mymt_' + e, 'allmymt_' + e, 'mymtg_' + e, 'planmtg_' + e);
    ['0', '1'].forEach(function(f) {
      keys.push('stats_' + e + '_' + f + '_');
      dists.forEach(function(d) { keys.push('stats_' + e + '_' + f + '_' + d); });
    });
  });
  for (var i = 0; i < keys.length; i += 100) cDel.apply(null, keys.slice(i, i + 100));
  sheetRowsDropAll_();
  Logger.log('Cleared ' + keys.length + ' cached entries for ' + people.length + ' people, and the shared sheet copies. ' +
             'Everyone sees the sheet as it is now on their next refresh.');
  return keys.length;
}

