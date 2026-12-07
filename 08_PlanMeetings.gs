// ------------------------------------------------------------
//  FEEDBACK ON A CONDUCTED MEETING
// ------------------------------------------------------------
// A State or Zone lead reading a conducted meeting can send the officer who
// filed it whatever they have to say about it: a question, a correction, a
// request, or that it was good work. It goes out as one email and the reply
// comes back to them, so the exchange lives in both mailboxes.
//
// NOTHING IS STORED. That is the decision, not an omission: the email already
// sits in both people's inboxes, searchable, so a copy in a sheet would be a
// second worse record to keep in step with the first. It also means no Comments
// tab, no unread counts, and no new screen to build or maintain.
//
// The officer's address is looked up here from the meeting id rather than sent
// up by the browser, so the page never has to hold anyone's email.
// Each feedback carries a request id from the page. A reply can be lost on the
// way back while the email has gone (2 Oct 2026: "Not sent: Failed to fetch",
// and the email arrived), so the page sends the same feedback again with the
// same id. The id is remembered here: 'pending' while sending, then who it went
// to, for half an hour. A repeat is answered without a second email.
var FEEDBACK_SEEN_SECS = 1800;
function sendMeetingFeedback(session, meetingId, text, reqId) {
  var seenKey = reqId ? 'fbsent_' + reqId.toString().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60) : '';
  var seenCache = CacheService.getScriptCache();
  if (seenKey) {
    var seen = null;
    try { seen = seenCache.get(seenKey); } catch (e) {}
    if (seen === 'pending') return { success:false, message:'IN_PROGRESS' };
    if (seen) return { success:true, sentTo:seen, repeat:true };
  }
  meetingId = (meetingId || '').toString().trim();
  text      = (text || '').toString().trim();
  if (!meetingId) return { success:false, message:'No meeting id' };
  if (text.length < 5) return { success:false, message:'Please write your feedback first.' };
  if (text.length > 4000) text = text.substring(0, 4000);

  var role = (session.role || '').toString();
  if (role !== 'State' && role !== 'Zone' && role !== 'District') return { success:false, message:'FORBIDDEN' };

  var cd = sheetRows_(CONDUCTED_SHEET) || [];
  var m = null;
  for (var i = 1; i < cd.length; i++) {
    if ((cd[i][0] || '').toString().trim() !== meetingId) continue;
    m = { district:(cd[i][1]||'').toString(),  officer:(cd[i][2]||'').toString(),
          email:(cd[i][4]||'').toString().trim(),
          name:(cd[i][9]||'').toString(),      post:(cd[i][10]||'').toString(),
          purpose:(cd[i][11]||'').toString(),  date:fmtDateVal(cd[i][13]),
          notes:(cd[i][15]||'').toString(),    mom:(cd[i][17]||'').toString() };
    break;
  }
  if (!m) return { success:false, message:'That meeting was not found.' };
  if (!m.email) return { success:false, message:'No email is recorded against that meeting, so nobody can be written to.' };

  // A zone lead may only write about their own zone. State may write about any.
  // Both sides go through the canonical key first. The Zone column is typed by
  // hand, so "UP Zone 1" and "up zone-1" are the same zone as far as every
  // other screen is concerned, and comparing the raw string would lock out a
  // lead whose Zone Meetings tab works perfectly well.
  if (role === 'Zone') {
    var mine = findZoneKey_((session.zone || '').toString());
    if (!mine || districtToZone_(m.district) !== mine) return { success:false, message:'FORBIDDEN' };
  }

  // A district lead may write about meetings in their own districts (12 Oct 2026).
  if (role === 'District') {
    var myDs = (session.districts && session.districts.length) ? session.districts : [session.district];
    if (!myDs.some(function(d) { return normDist_(d) === normDist_(m.district); })) return { success:false, message:'FORBIDDEN' };
  }

  var from = (session.name || session.email || 'A colleague').toString();
  var subj = 'Feedback on your meeting with ' + (m.name || m.post || 'an official') +
             ' (' + m.date + ')';

  var body =
    '<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#111827;line-height:1.6;">' +
    '<p>' + _emailEsc(from) + ' has sent you feedback on a meeting you recorded.</p>' +
    '<div style="border-left:3px solid #7B1010;background:#FAFAFA;padding:10px 14px;margin:14px 0;white-space:pre-wrap;">' +
      _emailEsc(text) +
    '</div>' +
    '<p style="margin:16px 0 6px;font-weight:600;">The meeting</p>' +
    '<table style="font-size:13px;color:#374151;border-collapse:collapse;">' +
      '<tr><td style="padding:2px 12px 2px 0;color:#6B7280;">Date</td><td>' + _emailEsc(m.date) + '</td></tr>' +
      '<tr><td style="padding:2px 12px 2px 0;color:#6B7280;">District</td><td>' + _emailEsc(m.district) + '</td></tr>' +
      '<tr><td style="padding:2px 12px 2px 0;color:#6B7280;">Met</td><td>' + _emailEsc(m.name) +
        (m.post ? ', ' + _emailEsc(m.post) : '') + '</td></tr>' +
      '<tr><td style="padding:2px 12px 2px 0;color:#6B7280;">Purpose</td><td>' + _emailEsc(m.purpose) + '</td></tr>' +
      '<tr><td style="padding:2px 12px 2px 0;color:#6B7280;">Meeting ID</td><td>' + _emailEsc(meetingId) + '</td></tr>' +
    '</table>' +
    (m.notes ? '<p style="margin:16px 0 6px;font-weight:600;">What you wrote</p>' +
               '<div style="font-size:13px;color:#374151;white-space:pre-wrap;background:#F9FAFB;padding:10px 14px;border-radius:6px;">' +
               _emailEsc(m.notes) + '</div>' : '') +
    (m.mom ? '<p style="margin:14px 0 0;"><a href="' + _emailEsc(m.mom) + '">Open the MoM</a></p>' : '') +
    '<p style="margin-top:18px;color:#6B7280;font-size:13px;">Just reply to this email to respond. ' +
      _emailEsc(from) + ' is on it and will get your reply.</p>' +
    '</div>';

  if (seenKey) { try { seenCache.put(seenKey, 'pending', 120); } catch (e) {} }
  try {
    MailApp.sendEmail({
      to: m.email,
      cc: session.email,          // so Reply All reaches the asker
      replyTo: session.email,     // and so does a plain Reply
      subject: subj,
      htmlBody: body,
      name: APP_SHORT + ' ' + STATE_NAME
    });
  } catch (e) {
    if (seenKey) { try { seenCache.remove(seenKey); } catch (e2) {} }
    return { success:false, message:'The email could not be sent: ' + e.message };
  }
  var sentTo = m.officer || m.email;
  if (seenKey) { try { seenCache.put(seenKey, sentTo, FEEDBACK_SEEN_SECS); } catch (e) {} }
  return { success:true, sentTo:sentTo };
}

// ------------------------------------------------------------
//  MEETINGS - SAVE
// ------------------------------------------------------------
// A meeting may be filed up to a day back (12 Oct 2026): someone is called in,
// the meeting happens, and it is planned and conducted afterwards. The page
// offers nothing earlier; this stops a date typed or sent by hand.
var PLAN_DATE_MSG = 'A meeting can be planned at most one day back. Please check the date.';
function planDateAllowed_(d) {
  var s = (d || '').toString().trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return true;   // not the form's own format: left to the other checks
  // Apps Script runs dates in the script's time zone, so the local parts are
  // the day in India.
  var y = new Date(Date.now() - 86400000);
  var yesterday = y.getFullYear() + '-' + ('0' + (y.getMonth() + 1)).slice(-2) + '-' + ('0' + y.getDate()).slice(-2);
  return s >= yesterday;
}

function saveMeeting(data) {
  try {
    // Re-verify employee is still active before saving
    if (!getEmployeeByEmail((data.email || '').trim().toLowerCase())) {
      return { success: false, message: 'ACCESS_REVOKED' };
    }

    // Second guard, in case a request ever reaches here without its form data.
    // The identity fields are stamped from the session, so without this a lost
    // body writes a row carrying only who and when, and no meeting at all.
    var req = [];
    if (!(data.meetingDate  || '').toString().trim()) req.push('date');
    if (!(data.adhikariName || '').toString().trim()) req.push('stakeholder name');
    if (!(data.adhikariPost || '').toString().trim()) req.push('stakeholder post');
    if (!(data.purpose      || '').toString().trim()) req.push('purpose');
    if (req.length) {
      // The page will not send a plan without these, so their absence means the
      // body was lost on the way. BODY_MISSING has the page send it again on
      // its own instead of asking the officer to press Save a second time.
      // Safe to repeat: nothing was written, and findRecentPlan_ below stops a
      // plan that did land from being filed twice.
      return { success: false, message: 'BODY_MISSING', missing: req };
    }

    if (!planDateAllowed_(data.meetingDate)) return { success: false, message: PLAN_DATE_MSG };

    if (sheetBreakerTripped_()) return { success: false, message: SHEET_BUSY_MSG };
    var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName(MEETINGS_SHEET);
    if (!sheet) return { success: false, message: 'Meetings sheet not found.' };

    // ── The same plan twice ───────────────────────────────────
    // Apps Script's front door is slow and sometimes answers with an error page
    // even though the script has already written the row, so an officer who
    // never sees a confirmation presses Save again. Instead of letting that
    // become a second meeting, hand back the one already in the sheet.
    var dupId = findRecentPlan_(sheet, data);
    if (dupId) return { success: true, meetingId: dupId, duplicate: true };

    var now   = new Date();
    var mtgId = 'MTG-' + now.getFullYear() +
                ('0'+(now.getMonth()+1)).slice(-2) +
                ('0'+now.getDate()).slice(-2) + '-' +
                ('0'+now.getHours()).slice(-2) + ('0'+now.getMinutes()).slice(-2) + ('0'+now.getSeconds()).slice(-2);

    // ── Upload meeting documents to Drive (optional) ──────────
    var docFolderUrl = '';
    try {
      if (data.documents && data.documents.length > 0) {
        var droot = getRootMeetingsFolder();
        var ddist = getOrCreateFolder(droot, data.district || 'General');
        var dmtg  = getOrCreateFolder(ddist, mtgId);
        var ddoc  = getOrCreateFolder(dmtg, 'Documents');
        ddoc.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        docFolderUrl = ddoc.getUrl();
        data.documents.forEach(function(doc, idx) {
          var decoded = Utilities.base64Decode(doc.data);
          var blob = Utilities.newBlob(decoded, doc.type || 'application/octet-stream',
                       doc.name || (mtgId + '_doc' + (idx+1)));
          var f = ddoc.createFile(blob);
          f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        });
      }
    } catch(docErr) { docFolderUrl = ''; }

    var row = [
      mtgId,                    // A  Meeting ID
      officialDistrict_(data.district),  // B  District
      data.employeeName || '',  // C  Employee Name
      data.designation  || '',  // D  Post
      data.email        || '',  // E  Email
      data.meetingDate  || '',  // F  Meeting Date
      data.meetingTime  || '',  // G  Meeting Time
      data.duration     || '',  // H  Duration
      meetingTypeOf_(data.meetingType),  // I  Meeting Type
      data.adhikariName || '',  // J  Stakeholder Name
      data.adhikariPost || '',  // K  Stakeholder Post
      data.purpose      || '',  // L  Meeting Purpose
      data.agenda       || '',  // M  Meeting Agenda
      'Planned',                // N  Status
      '',                       // O  Start Time (filled on update)
      '',                       // P  End Time   (filled on update)
      '',                       // Q  Reason     (filled on update)
      data.colleagueName|| '',  // R  Colleague Name
      data.colleaguePost   || '',  // S  Colleague Post
      now.toLocaleString('en-IN'), // T  Submitted At
      data.parentMeetingId || '',  // U  Parent Meeting ID (for follow-ups)
      docFolderUrl                 // V  Documents folder URL
    ];

    sheet.appendRow(row);
    var newRow = sheet.getLastRow();
    sheet.getRange(newRow, 7).setNumberFormat('@'); // keep Meeting Time as text
    // Only touched when a block was actually picked, so the usual save costs
    // neither the header read nor the extra write.
    if (data.adhikariBlock) {
      if (!sheet.getRange(1, COL_PLAN_SKBLOCK).getValue()) sheet.getRange(1, COL_PLAN_SKBLOCK).setValue('Stakeholder Block');
      sheet.getRange(newRow, COL_PLAN_SKBLOCK).setValue(data.adhikariBlock);
    }
    if (data.department) {
      if (!sheet.getRange(1, COL_PLAN_DEPT).getValue()) sheet.getRange(1, COL_PLAN_DEPT).setValue('Stakeholder Type');
      sheet.getRange(newRow, COL_PLAN_DEPT).setValue(data.department);
    }

    // ── Colleague email notification ──────────────────────────
    if (data.colleagueName && data.colleagueName.trim()) {
      try { sendColleagueNotification(data, mtgId); } catch(mailErr) { /* don't fail save if mail fails */ }
    }

    invalidateUser((data.email || '').trim().toLowerCase(), data.district);
    return { success: true, meetingId: mtgId, docUrl: docFolderUrl };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

// The moment encoded in a meeting id (MTG-YYYYMMDD-HHMMSS); 0 if it will not parse
function mtgIdTime_(id) {
  var m = /^MTG-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec((id || '').toString().trim());
  if (!m) return 0;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
}

// A plan by the same officer, for the same official, the same date and the same
// purpose, saved minutes ago: that is the same save arriving twice, not a second
// meeting. Returns its meeting id, or '' when this really is a new plan.
var DUP_PLAN_WINDOW_MS = 10 * 60 * 1000;
function findRecentPlan_(sheet, data) {
  try {
    var last = sheet.getLastRow();
    if (last < 2) return '';
    var from = Math.max(2, last - 200);   // a resend is always among the newest rows
    var rows = sheet.getRange(from, 1, last - from + 1, 14).getValues();
    function key(email, date, name, purpose) {
      return [(email || '').toString().trim().toLowerCase(),
              fmtDateVal(date),
              (name || '').toString().trim().toLowerCase(),
              (purpose || '').toString().trim().toLowerCase()].join('|');
    }
    var mine   = key(data.email, data.meetingDate, data.adhikariName, data.purpose);
    var cutoff = Date.now() - DUP_PLAN_WINDOW_MS;
    for (var i = rows.length - 1; i >= 0; i--) {
      var r = rows[i];
      if ((r[13] || '').toString().trim() !== 'Planned') continue;      // N  Status
      if (mtgIdTime_(r[0]) < cutoff) continue;                          // A  Meeting ID
      if (key(r[4], r[5], r[9], r[11]) === mine) return (r[0] || '').toString().trim();
    }
  } catch (e) { /* a guard that fails must never block a genuine save */ }
  return '';
}

// ------------------------------------------------------------
//  MEETINGS - GET (for logged-in employee)
// ------------------------------------------------------------
function getMyMeetings(email) {
  try {
    // Reading the whole plan sheet to pull out one officer's handful of rows
    // is the slow part of opening Manage Meetings.
    var _ck = 'planmtg_' + (email || '').trim().toLowerCase();   // mymtg_ belongs to getAllMyMeetings
    var _hit = cGet(_ck);
    if (_hit) return _hit;

    var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName(MEETINGS_SHEET);
    if (!sheet) return [];

    var sheetData = (sheetRows_(MEETINGS_SHEET) || []);
    var meetings  = [];
    var tz        = Session.getScriptTimeZone();
    for (var i = 1; i < sheetData.length; i++) {
      var rowEmail = sheetData[i][4] ? sheetData[i][4].toString().trim().toLowerCase() : '';
      if (rowEmail === email.trim().toLowerCase()) {
        var rawDate = sheetData[i][5];
        meetings.push({
          meetingId:    (sheetData[i][0]  || '').toString(),
          district:     (sheetData[i][1]  || '').toString(),
          employeeName: (sheetData[i][2]  || '').toString(),
          date:         fmtDateVal(rawDate),
          meetingTime:  fmtTimeVal(sheetData[i][6]),
          duration:     (sheetData[i][7]  || '').toString(),  // H
          type:         (sheetData[i][8]  || '').toString(),  // I
          adhikariName: (sheetData[i][9]  || '').toString(),  // J
          adhikariPost: (sheetData[i][10] || '').toString(),  // K
          adhikariBlock: (sheetData[i][COL_PLAN_SKBLOCK-1] || '').toString(),  // X
          department:   (sheetData[i][COL_PLAN_DEPT-1] || '').toString(),     // Y
          purpose:      (sheetData[i][11] || '').toString(),  // L
          agenda:       (sheetData[i][12] || '').toString(),  // M
          status:       (sheetData[i][13] || '').toString(),  // N
          startTime:    (sheetData[i][14] || '').toString(),  // O
          endTime:      (sheetData[i][15] || '').toString(),  // P
          reason:       (sheetData[i][16] || '').toString(),  // Q
          colleagueName:(sheetData[i][17] || '').toString(),  // R
          colleaguePost:(sheetData[i][18] || '').toString(),  // S
          parentMeetingId: (sheetData[i][20] || '').toString(), // U
          docUrl:       (sheetData[i][21] || '').toString()   // V  Documents folder
        });
      }
    }
    cPut(_ck, meetings, 600);   // 10 min; every write path clears it anyway
    return meetings;
  } catch (err) {
    return [];
  }
}

// ------------------------------------------------------------
//  DISTRICT EMPLOYEES - for colleague picker
// ------------------------------------------------------------
function getDistrictEmployees(district, currentEmail) {
  var distKey = 'distEmp_' + normDist_(district).toLowerCase();
  var cur     = currentEmail.trim().toLowerCase();
  var cached  = cGet(distKey);
  if (cached) return cached.filter(function(r){ return r._email !== cur; });

  var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(EMPLOYEE_SHEET);
  if (!sheet) return [];

  var data = sheet.getDataRange().getValues();
  var all  = [];
  var distN = normDist_(district);
  for (var i = 1; i < data.length; i++) {
    var e = data[i][4] ? data[i][4].toString().trim().toLowerCase() : '';
    if (data[i][0] && normDist_(data[i][0]) === distN) {
      all.push({
        name:        (data[i][2] || '').toString().trim(),
        designation: (data[i][3] || '').toString().trim(),
        district:    (data[i][0] || '').toString().trim(),
        block:       (data[i][1] || '').toString().trim(),
        _email:      e
      });
    }
  }
  cPut(distKey, all, C_TTL_DROP);
  return all.filter(function(r){ return r._email !== cur; });
}

// ------------------------------------------------------------
//  ALL EMPLOYEES - for colleague picker (no district filter)
// ------------------------------------------------------------
function getAllEmployees(currentEmail) {
  var cur    = currentEmail.trim().toLowerCase();
  var cached = cGet('allEmp');
  if (cached) return cached.filter(function(r){ return r._email !== cur; });

  var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(EMPLOYEE_SHEET);
  if (!sheet) return [];
  var data  = sheet.getDataRange().getValues();
  var all   = [];
  for (var i = 1; i < data.length; i++) {
    var emp = data[i][4] ? data[i][4].toString().trim().toLowerCase() : '';
    if (!emp) continue;
    all.push({
      name:        (data[i][2] || '').toString().trim(),
      designation: (data[i][3] || '').toString().trim(),
      district:    (data[i][0] || '').toString().trim(),
      block:       (data[i][1] || '').toString().trim(),
      _email:      emp
    });
  }
  all.sort(function(a, b) { return a.name.localeCompare(b.name); });
  cPut('allEmp', all, C_TTL_DROP);
  return all.filter(function(r){ return r._email !== cur; });
}

// ------------------------------------------------------------
//  ZONE TEAM EMPLOYEES - for colleague picker (Zone role)
//  All employees in the user's zone + all State-team members
// ------------------------------------------------------------
function getZoneTeamEmployees(zone, currentEmail) {
  var zkey   = findZoneKey_(zone);
  var cur    = (currentEmail || '').trim().toLowerCase();
  var cacheKey = 'zoneEmp_' + zkey;
  var cached = cGet(cacheKey);
  if (cached) return cached.filter(function(r){ return r._email !== cur; });

  var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(EMPLOYEE_SHEET);
  if (!sheet) return [];
  var data  = sheet.getDataRange().getValues();
  // Cols: District(0), Block(1), Name(2), Designation(3), Email(4), Role(5), Zone(6)
  var all = [];
  for (var i = 1; i < data.length; i++) {
    var emp = data[i][4] ? data[i][4].toString().trim().toLowerCase() : '';
    if (!emp) continue;
    // Zone membership = the employee's (admin) district's zone, or their own
    // Zone-column value (covers the zone lead whose district is blank).
    var empZone = districtToZone_(data[i][0]) || findZoneKey_(data[i][6]);
    var role    = (data[i][5] || '').toString().trim().toLowerCase();
    if ((zkey && empZone === zkey) || role === 'state') {
      all.push({
        name:        (data[i][2] || '').toString().trim(),
        designation: (data[i][3] || '').toString().trim(),
        district:    (data[i][0] || '').toString().trim(),
        block:       (data[i][1] || '').toString().trim(),
        _email:      emp
      });
    }
  }
  all.sort(function(a, b) { return a.name.localeCompare(b.name); });
  cPut(cacheKey, all, C_TTL_DROP);
  return all.filter(function(r){ return r._email !== cur; });
}

// ------------------------------------------------------------
//  MEETING - UPDATE STATUS (from Manage Meetings)
// ------------------------------------------------------------
function updateMeetingStatus(meetingId, updateData) {
  try {
    var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName(MEETINGS_SHEET);
    if (!sheet) return { success: false, message: 'Sheet not found.' };

    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if (data[i][0] && data[i][0].toString() === meetingId) {
        var reason = updateData.reason || '';
        if (updateData.postponedDate) {
          reason = (reason ? reason + ' | ' : '') + 'New Date: ' + updateData.postponedDate;
        }
        sheet.getRange(i + 1, 14).setValue(updateData.status    || ''); // N Status
        sheet.getRange(i + 1, 15).setValue(updateData.startTime || ''); // O Start
        sheet.getRange(i + 1, 16).setValue(updateData.endTime   || ''); // P End
        sheet.getRange(i + 1, 17).setValue(reason);                     // Q Reason
        return { success: true };
      }
    }
    return { success: false, message: 'Meeting ID not found.' };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

// ------------------------------------------------------------
//  TIME HELPER - Sheets stores time as Dec-30-1899 Date objects.
//  Historical timezone offset for Asia/Kolkata is NOT +5:30,
//  so Utilities.formatDate gives wrong hour. Use UTC directly.
// ------------------------------------------------------------
function fmtTimeVal(t) {
  if (!(t instanceof Date)) return (t || '').toString();
  var h = t.getUTCHours(), mn = t.getUTCMinutes();
  var ap = h >= 12 ? 'PM' : 'AM';
  return (h % 12 || 12) + ':' + (mn < 10 ? '0' : '') + mn + ' ' + ap;
}

// Formats a date cell value as "15 Apr 2026"
// Handles: Date object | "YYYY-MM-DD" | "DD-MM-YYYY" | already formatted string
function fmtDateVal(d) {
  if (!d) return '';
  var MN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  if (d instanceof Date) {
    return d.getDate() + ' ' + MN[d.getMonth()] + ' ' + d.getFullYear();
  }
  var s = d.toString().trim();
  // YYYY-MM-DD → "15 Apr 2026"
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    var p = s.split('-');
    return parseInt(p[2]) + ' ' + MN[parseInt(p[1])-1] + ' ' + p[0];
  }
  // DD-MM-YYYY → "15 Apr 2026"
  if (/^\d{2}-\d{2}-\d{4}$/.test(s)) {
    var p2 = s.split('-');
    return parseInt(p2[0]) + ' ' + MN[parseInt(p2[1])-1] + ' ' + p2[2];
  }
  return s; // already formatted or unknown - return as-is
}

// ------------------------------------------------------------
//  DRIVE - get or create folder by name under parent
// ------------------------------------------------------------
function getOrCreateFolder(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

// The state's own meetings folder, opened by its id. This used to look up a
// folder named EG-GR-Meetings in the owner's Drive, which is UP's: Rajasthan
// runs as the same account, so its photos, minutes and documents went into
// UP's folder, and searching the Drive root by name, then resetting the
// folder's sharing, cost a second or two on every save (found 2 Oct 2026).
// The folder's own sharing is left as set in Drive; each meeting folder and
// file is shared view-only by link where it is made.
function getRootMeetingsFolder() {
  return DriveApp.getFolderById(DRIVE_ROOT_ID);
}

