// ============================================================
//  TIER 2 - GOOGLE CALENDAR (planned meetings -> officer calendar)
//  Creates a Calendar event for each future Planned/Follow-up meeting and
//  invites the officer (and colleague/stakeholder if an email is present).
//  Event id stored in Plan Meetings col W to avoid duplicates.
// ============================================================
var COL_CAL_EVENT = 23;   // W in Plan Meetings
// The block a block-level official sits in. Kept separate from the officer's
// own block, which is what the sheets already carried and is only a proxy.
var COL_PLAN_SKBLOCK = 24;   // X in Plan Meetings
var COL_CON_SKBLOCK  = 31;   // AE in Conducted Meetings
// Meeting types (6 Oct 2026, from the team's feedback): One-on-One, Group/Joint
// Meeting and Field Visit. Group Meeting and Joint Visit were hard to tell
// apart, and a Dept. Review is a group meeting too. A page still open from
// before saves under the new name, and older rows are counted under it.
var MEETING_TYPE_ALIAS = { 'group meeting':'Group/Joint Meeting', 'joint visit':'Group/Joint Meeting',
                           'dept. review':'Group/Joint Meeting' };
function meetingTypeOf_(t) {
  t = (t || '').toString().trim();
  return MEETING_TYPE_ALIAS[t.toLowerCase()] || t;
}

// The official's department (Stakeholder Type), picked from the "Stakeholder
// Type" tab when planning and carried to the conducted row (6 Oct 2026).
var COL_PLAN_DEPT    = 25;   // Y in Plan Meetings
var COL_CON_DEPT     = 33;   // AG in Conducted Meetings
// What the officer says came out of the meeting. Asked rather than inferred:
// they were there, and this number will end up judging them, so a model's
// guess is the wrong thing to build it on.
var COL_CON_OUTCOME  = 32;   // AF in Conducted Meetings
// What "Other" was, in the officer's words (12 Oct 2026); AF then says Other.
var COL_CON_OUTCOME_NOTE = 34;   // AH in Conducted Meetings

function parseStart_(dateStr, timeStr) {
  var p = (dateStr||'').toString().trim().split(' '); if (p.length < 3) return null;
  var day = parseInt(p[0],10), mon = _RPT_MONTHS.indexOf(p[1]), yr = parseInt(p[2],10);
  if (isNaN(day) || mon < 0 || isNaN(yr)) return null;
  var h = 10, mi = 0;
  var mt = (timeStr||'').toString().trim().match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
  if (mt) { h = parseInt(mt[1],10); mi = parseInt(mt[2],10); var ap=(mt[3]||'').toLowerCase(); if(ap==='pm'&&h<12)h+=12; if(ap==='am'&&h===12)h=0; }
  return new Date(yr, mon, day, h, mi, 0);
}
function durMin_(s){ s=(s||'').toString().toLowerCase(); var m=s.match(/(\d+)/); var n=m?parseInt(m[1],10):0; if(s.indexOf('hour')>=0||s.indexOf('hr')>=0) return (n||1)*60; if(s.indexOf('min')>=0) return n||30; return 60; }

// The sync only ever added events, so a meeting deleted, not held or moved
// stayed on the calendar as first planned (6 Oct 2026). These keep the event
// in step. Best effort: a calendar error never fails the save it follows.
function calEventOf_(eventId) {
  eventId = (eventId || '').toString().trim();
  if (!eventId) return null;
  try { return CalendarApp.getDefaultCalendar().getEventById(eventId); } catch (e) { return null; }
}
function calEventDrop_(eventId) {
  var ev = calEventOf_(eventId);
  if (!ev) return false;
  try { ev.deleteEvent(); return true; } catch (e) { return false; }
}
function calEventMove_(eventId, dateVal, timeVal, durVal) {
  var ev = calEventOf_(eventId);
  if (!ev) return false;
  try {
    var start = parseStart_(fmtDateVal(dateVal), fmtTimeVal(timeVal));
    if (!start) return false;
    if (ev.isAllDayEvent()) ev.setAllDayDate(start);
    else ev.setTime(start, new Date(start.getTime() + durMin_(durVal) * 60000));
    return true;
  } catch (e) { return false; }
}

// mode 'test' invites only the admin (review); 'live' invites the officer + stores the event id.
function syncCalendarEvents(mode, limit) {
  mode = mode || 'test'; limit = limit || 20;
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), sh = ss.getSheetByName(MEETINGS_SHEET);
  if (!sh) return { success:false, message:'no plan sheet' };
  if (!sh.getRange(1, COL_CAL_EVENT).getValue()) sh.getRange(1, COL_CAL_EVENT).setValue('Calendar Event ID');
  var data = sh.getDataRange().getValues();
  var cal = CalendarApp.getDefaultCalendar();
  var done = 0, out = [], now = Date.now();
  for (var i = 1; i < data.length && done < limit; i++) {
    if (!data[i][0]) continue;
    var status = (data[i][13]||'Planned').toString();
    // Postponed is still upcoming: one moved before its event was made gets one at the new date.
    if (status !== 'Planned' && status !== 'Follow-up' && status !== 'Postponed') continue;
    if ((data[i][COL_CAL_EVENT-1]||'').toString().trim()) continue;   // already synced
    var timeStr = (data[i][6]||'').toString();
    var hasTime = /(\d{1,2}):(\d{2})/.test(timeStr);                  // no time -> all-day event, never a fake 10am
    var start = parseStart_(fmtDateVal(data[i][5]), timeStr);
    if (!start) continue;
    if (start.getTime() < now - 3600000) continue;                    // skip past meetings
    var end = new Date(start.getTime() + durMin_(data[i][7]) * 60000);
    var officer = (data[i][4]||'').toString().trim();
    var title = 'GR Meeting: ' + (data[i][9]||'Stakeholder') + (data[i][11] ? ' (' + data[i][11] + ')' : '');
    var desc = 'Stakeholder: ' + (data[i][9]||'') + ' ' + (data[i][10]||'') +
               ((data[i][COL_PLAN_DEPT-1]||'') ? '\nDepartment: ' + data[i][COL_PLAN_DEPT-1] : '') +
               '\nPurpose: ' + (data[i][11]||'') + '\nAgenda: ' + (data[i][12]||'') +
               '\nType: ' + (data[i][8]||'') + (data[i][17] ? '\nColleague: ' + data[i][17] : '') + '\nvia ' + APP_SHORT;
    var guests = (mode==='live') ? officer : REPORT_TEST_EMAIL;
    try {
      var opts = { description:desc + (hasTime ? '' : '\nTime not specified when planned'), location:(data[i][1]||'').toString(), guests:guests, sendInvites:true };
      var ev = hasTime ? cal.createEvent(title, start, end, opts)
                       : cal.createAllDayEvent(title, start, opts);
      if (mode==='live') sh.getRange(i+1, COL_CAL_EVENT).setValue(ev.getId());
      done++; out.push(title + ' @ ' + start + ' -> ' + guests);
    } catch(e){ out.push('FAIL ' + data[i][0] + ' ' + e.message); }
  }
  Logger.log('Calendar events created: ' + done); Logger.log(out.join('\n'));
  return { success:true, mode:mode, created:done, details:out };
}
function calendarJob() {
  // Keeps the sign-in copy of the employee master current, so a Sheets outage
  // can never stop anyone logging in. Wrapped, because refreshing the copy is
  // not worth failing the calendar sync over.
  try { mtgDeletePending_(); } catch (e) {}   // a held meeting the team asked to remove
  try { empAddPending_(); }    catch (e) {}   // staff the team asked to add
  try { EMP_refreshMirror(); } catch (e) {}
  try { PURPOSE_refresh(); }   catch (e) {}
  try { POST_refresh(); }      catch (e) {}
  try { DEPT_refresh(); }      catch (e) {}
  return syncCalendarEvents('live', 30);
}
function installCalendarTrigger() {
  ScriptApp.getProjectTriggers().forEach(function(t){ if (t.getHandlerFunction()==='calendarJob') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('calendarJob').timeBased().everyHours(1).create();
  return 'Calendar trigger installed: calendarJob runs hourly.';
}
// ---- Run from the editor ----
// Which automatic triggers are actually installed right now?
// ── Letting a besieged document breathe ─────────────────────────────────
// SHEET_probe showed the Sheets service healthy and only our document refusing
// to open. Everything that opens it holds it for up to eight minutes while it
// waits, and the hourly jobs, the half hourly snapshot and every app request
// kept arriving before the last ones had died, so the document never came free.
// These two take the hourly jobs off for a while and put them back exactly as
// they were. The monthly report and the weekly nudge are left alone.
var HOURLY_JOBS = ['taggingJob', 'escalationJob', 'calendarJob'];

function TRIGGERS_pauseHourly() {
  var removed = [];
  ScriptApp.getProjectTriggers().forEach(function(t) {
    var fn = t.getHandlerFunction();
    if (HOURLY_JOBS.indexOf(fn) >= 0) { ScriptApp.deleteTrigger(t); removed.push(fn); }
  });
  PropertiesService.getScriptProperties().setProperty('PAUSED_HOURLY', JSON.stringify(removed));
  Logger.log('Paused: ' + (removed.join(', ') || 'nothing was installed') +
             String.fromCharCode(10) + 'Put them back later with TRIGGERS_restoreHourly().');
  return removed;
}

function TRIGGERS_restoreHourly() {
  var was = [];
  try { was = JSON.parse(PropertiesService.getScriptProperties().getProperty('PAUSED_HOURLY') || '[]'); } catch (e) {}
  var have = ScriptApp.getProjectTriggers().map(function(t) { return t.getHandlerFunction(); });
  var back = [];
  if (was.indexOf('taggingJob')    >= 0 && have.indexOf('taggingJob')    < 0) { installTaggingTrigger();    back.push('taggingJob'); }
  if (was.indexOf('escalationJob') >= 0 && have.indexOf('escalationJob') < 0) { installEscalationTrigger(); back.push('escalationJob'); }
  if (was.indexOf('calendarJob')   >= 0 && have.indexOf('calendarJob')   < 0) { installCalendarTrigger();   back.push('calendarJob'); }
  PropertiesService.getScriptProperties().deleteProperty('PAUSED_HOURLY');
  Logger.log('Restored: ' + (back.join(', ') || 'nothing to restore'));
  return back;
}

// ── Plan B: a fresh copy of the document ────────────────────────────────
// Goes through Drive rather than Sheets, so it can copy a document that Sheets
// itself will not open. Prints the new id and url. NOTHING is switched over by
// this: the script keeps using the old document until SPREADSHEET_ID in the code
// is changed to the new id and redeployed. The old file stays where it is.
function SHEET_makeCopy() {
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
  var src   = DriveApp.getFileById(SPREADSHEET_ID);
  var copy  = src.makeCopy(src.getName() + ' (copy ' + stamp + ')');
  Logger.log('Copied.' + String.fromCharCode(10) +
             'New id : ' + copy.getId() + String.fromCharCode(10) +
             'New url: ' + copy.getUrl() + String.fromCharCode(10) +
             'Send the id back to switch the script over to it.');
  return copy.getId();
}

function TRIGGER_status() {
  var t = ScriptApp.getProjectTriggers().map(function(x){ return x.getHandlerFunction(); });
  var want = ['monthlyReportJob','taggingJob','escalationJob','calendarJob','nudgeJob'];
  var out = {};
  want.forEach(function(w){ out[w] = t.indexOf(w) >= 0 ? 'INSTALLED' : 'not installed'; });
  out._allTriggers = t;
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// Full picture: is the hourly job on, which calendar do events land on,
// and which upcoming meetings are still unsynced?
function CAL_status() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), sh = ss.getSheetByName(MEETINGS_SHEET);
  if (!sh) return { error:'no plan sheet' };
  var data = sh.getDataRange().getValues(), now = Date.now(), up = [];
  for (var i = 1; i < data.length; i++) {
    if (!data[i][0]) continue;
    var status = (data[i][13]||'Planned').toString();
    if (status !== 'Planned' && status !== 'Follow-up') continue;
    var timeStr = (data[i][6]||'').toString();
    var start = parseStart_(fmtDateVal(data[i][5]), timeStr);
    if (!start || start.getTime() < now - 3600000) continue;          // upcoming only
    up.push({ id:data[i][0], date:fmtDateVal(data[i][5]), time:timeStr || '(no time)',
              officer:(data[i][4]||'').toString(),
              synced:(data[i][COL_CAL_EVENT-1]||'').toString().trim() ? 'YES' : 'NO' });
  }
  var trig = ScriptApp.getProjectTriggers().map(function(t){ return t.getHandlerFunction(); });
  var res = {
    hourlyTrigger: trig.indexOf('calendarJob') >= 0 ? 'INSTALLED' : 'NOT INSTALLED',
    eventsLandOnCalendar: CalendarApp.getDefaultCalendar().getName(),
    upcomingCount: up.length,
    upcoming: up
  };
  Logger.log(JSON.stringify(res, null, 2));
  return res;
}

function CAL_test()        { return syncCalendarEvents('test', 5); }    // 5 events, invite admin only (review)
function CAL_live()        { return syncCalendarEvents('live', 30); }   // invite officers, store ids
function CAL_installAuto() { return installCalendarTrigger(); }         // hourly auto

