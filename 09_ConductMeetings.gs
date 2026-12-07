// ------------------------------------------------------------
//  CONDUCT MEETING - saves to Conducted sheet, Drive, MoM
// ------------------------------------------------------------
// Does this read like a record of a real meeting, or like someone filling the
// box to get past it? Deterministic on purpose: it runs before anything is
// written, and before the browser sends anything at all, so a poor note costs
// nobody a round trip and, above all, never reaches the sheet. Returns '' when
// the note is fine, or a short reason when it is not.
var NOTE_PLACEHOLDERS = {
  test:1, testing:1, tests:1, abc:1, xyz:1, asdf:1, qwerty:1, sample:1, dummy:1,
  na:1, none:1, nil:1, nothing:1, ok:1, okay:1, done:1, yes:1, no:1, good:1,
  check:1, checking:1, demo:1, blah:1, kuch:1, nahi:1, koi:1
};
// Turned off with NOTE_gate_off() and back on with NOTE_gate_on(). It was
// asked for in the afternoon and got in the way the same night, so it is a
// switch rather than a decision taken once.
function noteGateOn_() {
  try { return PropertiesService.getScriptProperties().getProperty('NOTE_GATE') !== 'off'; }
  catch (e) { return true; }
}
function NOTE_gate_off() { PropertiesService.getScriptProperties().setProperty('NOTE_GATE', 'off');
                           Logger.log('Note check OFF. Whatever is written will save.'); return 'off'; }
function NOTE_gate_on()  { PropertiesService.getScriptProperties().deleteProperty('NOTE_GATE');
                           Logger.log('Note check ON again.'); return 'on'; }

function noteLooksFake_(text) {
  if (!noteGateOn_()) return '';
  var t = (text || '').toString().toLowerCase();
  // The form's own labels are not the officer's words
  t = t.replace(/discussed:/g, ' ').replace(/official said:/g, ' ').replace(/next step:/g, ' ');
  var words = t.split(/\s+/)
    .map(function(w) { return w.replace(/[.,;:!?()\[\]'"\/\_-]+/g, ''); })
    .filter(function(w) { return w.length > 1; });
  if (words.length < 4) return 'it is only a few words';

  var count = {}, uniq = 0, top = 0;
  words.forEach(function(w) {
    if (!count[w]) { count[w] = 0; uniq++; }
    count[w]++;
    if (count[w] > top) top = count[w];
  });
  if (uniq < 4) return 'it is the same few words over and over';
  if (top >= 4 && (top / words.length) > 0.45) return 'one word is repeated over and over';

  var real = 0;
  for (var w2 in count) { if (!NOTE_PLACEHOLDERS[w2]) real++; }
  if (real < 3) return 'it is filler words rather than what happened';
  return '';
}

// One save of a meeting at a time. A save with a MoM can outlast the browser's
// patience; the page then asks again or the officer presses Save again, and a
// second save that started before the first had written its row would file the
// meeting twice. While one is running, another for the same meeting is told so
// and the page waits for the first (2 Oct 2026). Five minutes, inside the six an
// execution may run, so a crashed save cannot block the meeting for long.
var CONDUCT_LOCK_SECS = 300;
function conductMeeting(payload) {
  var key = 'conducting_' + ((payload && payload.meetingId) || '').toString().trim();
  var cache = CacheService.getScriptCache();
  try { if (cache.get(key)) return { success: false, message: 'IN_PROGRESS' }; cache.put(key, '1', CONDUCT_LOCK_SECS); } catch (e) {}
  try { return conductMeetingNow_(payload); }
  finally { try { cache.remove(key); } catch (e) {} }
}

function conductMeetingNow_(payload) {
  try {
    payload.district = officialDistrict_(payload.district);   // the official name on new rows
    if (sheetBreakerTripped_()) return { success: false, message: SHEET_BUSY_MSG };
    var ss  = SpreadsheetApp.openById(SPREADSHEET_ID);
    var tz  = Session.getScriptTimeZone();
    var now = new Date();

    // The note quality check was removed on 17 Sep 2026 at Alok's request: it
    // was refusing real conducts and costing more than it caught. Judging the
    // notes is back to being a training matter, not the software's job.

    // What the officer writes is saved as written. The check that refused a note
    // repeated word for word from an earlier meeting was removed on 2 Oct 2026 at
    // Alok's request, as the note quality check was on 17 Sep.

    // ── Already recorded ──────────────────────────────────────
    // One meeting, one conducted record. When the front door was slow the
    // browser gave up, said it had failed and let the officer save again, so
    // the same meeting landed in the sheet twice and was counted twice in
    // every report. Checked before the photos are uploaded, so a second
    // attempt does not leave stray files in Drive either.
    try {
      var cDone = ss.getSheetByName(CONDUCTED_SHEET);
      if (cDone && cDone.getLastRow() > 1) {
        var doneIds = cDone.getRange(2, 1, cDone.getLastRow() - 1, 1).getValues();
        var wantId  = (payload.meetingId || '').toString().trim();
        for (var aI = doneIds.length - 1; aI >= 0; aI--) {
          if ((doneIds[aI][0] || '').toString().trim() === wantId) {
            return { success: false, message: 'ALREADY_CONDUCTED' };
          }
        }
      }
    } catch (acErr) { /* never block a genuine conduct because this check failed */ }

    // 1. Find row in Plan Meetings (we'll delete it after saving)
    var planSheet = ss.getSheetByName(MEETINGS_SHEET);
    var momUrl = '', photoFolderUrl = '';
    var planRowIdx = -1;
    if (planSheet) {
      var pd = planSheet.getDataRange().getValues();
      for (var i = 1; i < pd.length; i++) {
        if ((pd[i][0] || '').toString() === payload.meetingId) {
          planRowIdx = i;
          // the department as planned, for the MoM, the follow-up and the conducted row
          if (!payload.department) payload.department = (pd[i][COL_PLAN_DEPT - 1] || '').toString().trim();
          break;
        }
      }
    }

    // 2. Save photos to Drive - wrapped in try-catch so sheet save always happens
    var photoError = '';
    try {
      if (payload.photos && payload.photos.length > 0) {
        var root  = getRootMeetingsFolder();
        var distF = getOrCreateFolder(root, payload.district || 'General');
        var mtgF  = getOrCreateFolder(distF, payload.meetingId);
        mtgF.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        photoFolderUrl = mtgF.getUrl();
        payload.photos.forEach(function(p, idx) {
          var ext  = (p.type || 'image/jpeg').split('/')[1] || 'jpg';
          var decoded = Utilities.base64Decode(p.data);
          var blob = Utilities.newBlob(decoded, p.type || 'image/jpeg',
                       payload.meetingId + '_' + (idx+1) + '.' + ext);
          var f = mtgF.createFile(blob);
          f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        });
      }
    } catch(de) { photoFolderUrl = ''; photoError = de.message || 'Drive error'; }

    // 3. Create follow-up meeting first (so followUpId goes into MoM)
    var followUpId = '';
    if (payload.followUp && payload.followUp.date) {
      try {
        var fuNow2 = new Date();
        followUpId = 'MTG-' + fuNow2.getFullYear() +
                     ('0'+(fuNow2.getMonth()+1)).slice(-2) +
                     ('0'+fuNow2.getDate()).slice(-2) + '-' +
                     ('0'+fuNow2.getHours()).slice(-2) + ('0'+fuNow2.getMinutes()).slice(-2) + ('0'+fuNow2.getSeconds()).slice(-2);
        var fuPlanSheet = ss.getSheetByName(MEETINGS_SHEET);
        if (fuPlanSheet) {
          fuPlanSheet.appendRow([
            followUpId, payload.district||'', payload.employeeName||'',
            payload.designation||'', payload.email||'',
            payload.followUp.date, payload.followUp.time||'',
            payload.duration||'', meetingTypeOf_(payload.meetingType),
            payload.adhikariName||'', payload.adhikariPost||'',
            payload.purpose||'', '',
            'Follow-up', '', '', '',
            payload.colleagueName||'', payload.colleaguePost||'',
            fuNow2.toLocaleString('en-IN'), payload.meetingId
          ]);
          fuPlanSheet.getRange(fuPlanSheet.getLastRow(), 7).setNumberFormat('@'); // keep time as text
          if (payload.department) fuPlanSheet.getRange(fuPlanSheet.getLastRow(), COL_PLAN_DEPT).setValue(payload.department);
        }
      } catch(fe) { followUpId = ''; }
    }

    // 4. Create MoM Google Doc (includes follow-up info)
    payload.followUpId = followUpId;
    // Writing the document is the slowest thing this request does, four to six
    // seconds of Google Docs calls, so the officer gets to say whether this
    // meeting needs one. The column simply stays empty when it does not.
    if (!payload.skipMom) {
      try { momUrl = createMoMDoc(payload, photoFolderUrl); } catch(e) { momUrl = ''; }
    }

    // 5. Save to Conducted Meetings sheet
    var cSheet = ss.getSheetByName(CONDUCTED_SHEET);
    if (!cSheet) {
      cSheet = ss.insertSheet(CONDUCTED_SHEET);
      var ch = ['Meeting ID','District','Employee Name','Post','Email',
                'Original Date','Original Time','Duration','Meeting Type',
                'Stakeholder Name','Stakeholder Post','Purpose','Agenda',
                'Conduct Date','Conduct Time','Key Points',
                'Photos Folder','MoM Doc','Colleague Name','Colleague Post','Conducted At','Govt MoM'];
      cSheet.appendRow(ch);
      cSheet.getRange(1,1,1,ch.length).setBackground('#166534').setFontColor('#fff').setFontWeight('bold');
      cSheet.setFrozenRows(1);
    }
    cSheet.appendRow([
      payload.meetingId,    payload.district,      payload.employeeName,
      payload.designation,  payload.email,
      payload.originalDate, payload.originalTime,  payload.duration,      payload.meetingType,
      payload.adhikariName, payload.adhikariPost,  payload.purpose,       payload.agenda,
      payload.conductDate,  payload.conductTime,   payload.keyPoints,
      photoFolderUrl,       momUrl,
      payload.colleagueName || '', payload.colleaguePost || '',
      now.toLocaleString('en-IN')
    ]);

    // force time columns to text so Sheets doesn't reparse them
    var clr = cSheet.getLastRow();
    cSheet.getRange(clr, 7).setNumberFormat('@');  // G Original Time
    cSheet.getRange(clr, 15).setNumberFormat('@'); // O Conduct Time

    // Carry the official's block over from the plan row rather than trusting
    // the client to send it back unchanged.
    try {
      if (!cSheet.getRange(1, COL_CON_SKBLOCK).getValue()) cSheet.getRange(1, COL_CON_SKBLOCK).setValue('Stakeholder Block');
      var skBlock = (payload.adhikariBlock || '').toString().trim();
      if (!skBlock && planSheet && planRowIdx > 0) {
        skBlock = (planSheet.getRange(planRowIdx + 1, COL_PLAN_SKBLOCK).getValue() || '').toString().trim();
      }
      if (skBlock) cSheet.getRange(clr, COL_CON_SKBLOCK).setValue(skBlock);
      if (payload.department) {
        if (!cSheet.getRange(1, COL_CON_DEPT).getValue()) cSheet.getRange(1, COL_CON_DEPT).setValue('Stakeholder Type');
        cSheet.getRange(clr, COL_CON_DEPT).setValue(payload.department);
      }
      if (!cSheet.getRange(1, COL_CON_OUTCOME).getValue()) cSheet.getRange(1, COL_CON_OUTCOME).setValue('Outcome');
      var oc = (payload.outcome || '').toString().trim();
      if (oc) cSheet.getRange(clr, COL_CON_OUTCOME).setValue(oc);
      var ocNote = (payload.outcomeOther || '').toString().trim();
      if (oc === 'Other' && ocNote) {
        if (!cSheet.getRange(1, COL_CON_OUTCOME_NOTE).getValue()) cSheet.getRange(1, COL_CON_OUTCOME_NOTE).setValue('Outcome (Other)');
        cSheet.getRange(clr, COL_CON_OUTCOME_NOTE).setValue(ocNote);
      }
    } catch (sbErr) { /* both are optional, never fail the conduct over them */ }

    // 5. Update status in Plan Meetings to "Conducted" - NEVER delete, keeps master ledger intact for dashboard reporting
    if (planSheet && planRowIdx > 0) {
      planSheet.getRange(planRowIdx + 1, 14).setValue('Conducted');
    }

    // 6. Send MoM email to colleague
    if (payload.colleagueName && payload.colleagueName.trim()) {
      try { sendMOMNotification(payload, momUrl, photoFolderUrl, followUpId); } catch(mailErr) { /* don't fail conduct if mail fails */ }
    }

    invalidateUser((payload.email || '').trim().toLowerCase(), payload.district);
    return { success: true, momUrl: momUrl, photoFolderUrl: photoFolderUrl, followUpId: followUpId, photoError: photoError };
  } catch(err) {
    return { success: false, message: err.message };
  }
}

// ------------------------------------------------------------
//  UPLOAD GOVT MoM - the meeting's conductor attaches the official
//  government-issued MoM (PDF only) to an already-conducted meeting.
//  Stored in CONDUCTED_SHEET column V ("Govt MoM"), comma-separated URLs.
// ------------------------------------------------------------
var GOVT_MOM_COL = 22;   // Column V (1-based) in the Conducted Meetings sheet

function uploadGovtMom(payload, session) {
  try {
    var meetingId = (payload && payload.meetingId || '').toString().trim();
    var files     = (payload && payload.files) || [];
    if (!meetingId)    return { success:false, message:'Missing meeting id' };
    if (!files.length) return { success:false, message:'No file provided' };

    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var cS = ss.getSheetByName(CONDUCTED_SHEET);
    if (!cS) return { success:false, message:'No conducted meetings found' };

    // Find the conducted row + verify the caller is the conductor
    var data = cS.getDataRange().getValues();
    var rowIdx = -1, rowEmail = '', district = '';
    for (var i = 1; i < data.length; i++) {
      if ((data[i][0] || '').toString() === meetingId) {
        rowIdx   = i;
        rowEmail = (data[i][4] || '').toString().trim().toLowerCase();  // E = conductor email
        district = (data[i][1] || '').toString();                       // B = district
        break;
      }
    }
    if (rowIdx < 0) return { success:false, message:'Meeting not found or not yet conducted' };

    var caller = (session && session.email || '').toString().trim().toLowerCase();
    if (!caller || caller !== rowEmail) {
      return { success:false, message:'Only the person who conducted this meeting can upload its Govt MoM.' };
    }

    // Validate (PDF only) + save to the meeting's Drive folder
    var root  = getRootMeetingsFolder();
    var distF = getOrCreateFolder(root, district || 'General');
    var mtgF  = getOrCreateFolder(distF, meetingId);
    try { mtgF.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch(e) {}

    var newUrls = [];
    for (var f = 0; f < files.length; f++) {
      var file = files[f];
      var type = (file.type || '').toString().toLowerCase();
      var name = (file.name || '').toString();
      var isPdf = type.indexOf('pdf') !== -1 || /\.pdf$/i.test(name);
      if (!isPdf) return { success:false, message:'Only PDF files are allowed for the Govt MoM.' };
      var decoded = Utilities.base64Decode(file.data);
      var blob = Utilities.newBlob(decoded, 'application/pdf',
                   meetingId + '_GovtMoM_' + (new Date().getTime()) + '_' + (f+1) + '.pdf');
      var saved = mtgF.createFile(blob);
      try { saved.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch(e) {}
      newUrls.push(saved.getUrl());
    }

    // Append to column V (keep anything previously uploaded)
    var existing = (data[rowIdx][GOVT_MOM_COL - 1] || '').toString().trim();
    var all = (existing ? existing.split(/\s*,\s*/) : []).concat(newUrls).filter(function(u){ return u; });
    cS.getRange(rowIdx + 1, GOVT_MOM_COL).setValue(all.join(', '));

    invalidateUser(rowEmail);   // clears mymtg_<email> + reportData so it shows immediately
    return { success:true, govtMom: all.join(', '), count: all.length, added: newUrls.length };
  } catch(err) {
    return { success:false, message: err.message };
  }
}

// ------------------------------------------------------------
//  MoM - auto Google Doc creation
// ------------------------------------------------------------
function createMoMDoc(d, photoFolderUrl) {
  var title = 'MoM | ' + d.meetingId + ' | ' + d.adhikariName + ' | ' + d.conductDate;
  var doc   = DocumentApp.create(title);
  var body  = doc.getBody();
  body.setMarginTop(36).setMarginBottom(36).setMarginLeft(54).setMarginRight(54);

  // Title
  var h = body.appendParagraph('MINUTES OF MEETING');
  h.setHeading(DocumentApp.ParagraphHeading.HEADING1);
  h.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  h.editAsText().setForegroundColor('#6B0F0F').setFontSize(18);

  body.appendParagraph('Educate Girls - ' + APP_SHORT + ' – ' + APP_NAME)
      .setAlignment(DocumentApp.HorizontalAlignment.CENTER)
      .editAsText().setFontSize(10).setForegroundColor('#888888').setItalic(true);
  body.appendHorizontalRule();

  function sec(t) {
    var p = body.appendParagraph(t);
    p.setHeading(DocumentApp.ParagraphHeading.HEADING2);
    p.editAsText().setForegroundColor('#1F4E79').setFontSize(12);
    return p;
  }

  // Meeting Details table
  sec('Meeting Details');
  var tblData = [
    ['Meeting ID',    d.meetingId   || '-'],
    ['Conduct Date',  d.conductDate + (d.conductTime ? '   ' + d.conductTime : '')],
    ['Planned Date',  d.originalDate || '-'],
    ['Meeting Type',  d.meetingType || '-'],
    ['Duration',      d.duration    || '-'],
    ['District',      d.district    || '-'],
    ['Purpose',       d.purpose     || '-']
  ];
  var tbl = body.appendTable(tblData);
  tbl.setBorderWidth(0.5);
  for (var r = 0; r < tblData.length; r++) {
    tbl.getCell(r, 0).editAsText().setBold(true).setForegroundColor('#374151');
    tbl.getCell(r, 0).setBackgroundColor('#F3F4F6');
  }

  // Stakeholder
  sec('Stakeholder / Official');
  body.appendParagraph((d.adhikariName || '-') + '   |   ' + (d.adhikariPost || '-'));
  if (d.department) body.appendParagraph('Department: ' + d.department);

  // Attendees
  sec('Attended By (EG Team)');
  body.appendParagraph((d.employeeName || '-') + '   (' + (d.designation || '-') + ')');
  // One line per colleague, each with their designation when the lists line up.
  var cNames = colleagueNames_(d.colleagueName);
  var cPosts = (d.colleaguePost || '').toString().split(',').map(function(x) { return x.trim(); });
  cNames.forEach(function(n, i) {
    var p = cNames.length === 1 ? (d.colleaguePost || '').toString().trim() : (cPosts[i] || '');
    body.appendParagraph(n + (p && p !== '-' ? '   (' + p + ')' : ''));
  });

  // Agenda
  sec('Agenda');
  body.appendParagraph(d.agenda || '-').editAsText().setItalic(true).setForegroundColor('#4B5563');

  // Meeting Documents (attached at plan time) - look up by meeting ID
  try {
    var _docUrl = d.docUrl || (getDocUrlMap_()[d.meetingId] || '');
    if (_docUrl) {
      sec('Meeting Documents');
      var docP = body.appendParagraph('');
      docP.appendText('Documents Folder Link: ').setBold(true);
      docP.appendText(_docUrl);
    }
  } catch(e) {}

  // Key Discussion Points
  sec('Key Discussion Points');
  var points = (d.keyPoints || '').split('\n').filter(function(p) { return p.trim(); });
  if (points.length) {
    points.forEach(function(pt) { body.appendListItem(pt.trim()); });
  } else {
    body.appendParagraph('-');
  }

  // Photos
  if (photoFolderUrl) {
    sec('Meeting Photos');
    var photoP = body.appendParagraph('');
    photoP.appendText('Drive Folder Link: ').setBold(true);
    photoP.appendText(photoFolderUrl);
  }

  // Follow-up
  if (d.followUp && d.followUp.date) {
    sec('Follow-up Meeting');
    var fuTbl = body.appendTable([
      ['Follow-up ID',   d.followUpId || '-'],
      ['Scheduled Date', d.followUp.date + (d.followUp.time ? '   ' + d.followUp.time : '')],
      ['With',           (d.adhikariName || '') + '   (' + (d.adhikariPost || '') + ')']
    ]);
    fuTbl.setBorderWidth(0.5);
    for (var fr = 0; fr < 3; fr++) {
      fuTbl.getCell(fr, 0).editAsText().setBold(true).setForegroundColor('#1D4ED8');
      fuTbl.getCell(fr, 0).setBackgroundColor('#EFF6FF');
    }
  }

  body.appendHorizontalRule();
  body.appendParagraph('Generated: ' + new Date().toLocaleString('en-IN') + '   |   ' + APP_SHORT + ' – ' + APP_NAME)
      .editAsText().setFontSize(9).setForegroundColor('#9CA3AF').setItalic(true);

  doc.saveAndClose();
  var file = DriveApp.getFileById(doc.getId());
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  // Filed in the meeting's own folder, photos or not. Without photos it used
  // to stay loose in the root of the owner's Drive.
  try {
    var distF = getOrCreateFolder(getRootMeetingsFolder(), d.district || 'General');
    file.moveTo(getOrCreateFolder(distF, d.meetingId));
  } catch(e) {}
  return doc.getUrl();
}

// ------------------------------------------------------------
//  POSTPONE MEETING - same ID, new date, history in sheet
// ------------------------------------------------------------
// ------------------------------------------------------------
//  WRITE ONCE
//  Google's front door can hold a request for a minute (measured 27 Sep 2026:
//  7 to 63 seconds for the same request). In that time an officer can close
//  the form, open the meeting again and send it a second time, and both
//  copies used to be written: MTG-20260927-142753 was recorded as not held
//  twice. postponeMeeting and cancelMeeting now check under a lock whether
//  the thing is already done, so a second copy finds it and writes nothing.
//  conductMeeting has had its own check (ALREADY_CONDUCTED) for a while.
// ------------------------------------------------------------
function withScriptLock_(fn) {
  var lock = LockService.getScriptLock(), got = false;
  // Never block a genuine save because the lock was busy: after 15 s it goes
  // ahead without one, which is no worse than before the lock existed.
  try { got = lock.tryLock(15000); } catch (le) {}
  try {
    var out = fn();
    // Written before the lock is let go, or the next copy could read the old status.
    if (got) { try { SpreadsheetApp.flush(); } catch (fe) {} }
    return out;
  } finally {
    if (got) { try { lock.releaseLock(); } catch (re) {} }
  }
}
// A date cell and the "2026-10-03" the page sends compare equal through this.
function dayKey_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return (v == null ? '' : v).toString().trim();
}

function postponeMeeting(payload) {
  return withScriptLock_(function() { return postponeMeeting_(payload); });
}
function postponeMeeting_(payload) {
  try {
    if (payload.email && !getEmployeeByEmail(payload.email.trim().toLowerCase())) {
      return { success: false, message: 'ACCESS_REVOKED' };
    }

    var ss  = SpreadsheetApp.openById(SPREADSHEET_ID);
    var now = new Date();

    // Update Plan Meetings: new date, status back to Planned
    var planSheet = ss.getSheetByName(MEETINGS_SHEET);
    if (planSheet) {
      var pd = planSheet.getDataRange().getValues();
      for (var i = 1; i < pd.length; i++) {
        if ((pd[i][0] || '').toString() === payload.meetingId) {
          // Already moved to this very date: this is the same request again.
          if ((pd[i][13] || '').toString().trim() === 'Postponed' &&
              dayKey_(pd[i][5]) === dayKey_(payload.newDate)) {
            return { success: true, already: true };
          }
          planSheet.getRange(i+1, 6).setValue(payload.newDate);    // F new date
          planSheet.getRange(i+1, 14).setValue('Postponed');       // N keep as Postponed so user sees it was rescheduled
          planSheet.getRange(i+1, 17).setValue('Postponed from ' + payload.originalDate + (payload.reason ? ': ' + payload.reason : '')); // Q reason
          calEventMove_(pd[i][COL_CAL_EVENT - 1], payload.newDate, pd[i][6], pd[i][7]);   // same time, new day
          break;
        }
      }
    }

    // Save to Postponed Meetings sheet for history
    var pSheet = ss.getSheetByName(POSTPONED_SHEET);
    if (!pSheet) {
      pSheet = ss.insertSheet(POSTPONED_SHEET);
      var ph = ['Meeting ID','District','Employee Name','Email',
                'Stakeholder Name','Stakeholder Post','Purpose',
                'Original Date','New Date','Reason','Postponed At'];
      pSheet.appendRow(ph);
      pSheet.getRange(1,1,1,ph.length).setBackground('#B45309').setFontColor('#fff').setFontWeight('bold');
      pSheet.setFrozenRows(1);
    }
    pSheet.appendRow([
      payload.meetingId,    payload.district,    payload.employeeName, payload.email,
      payload.adhikariName, payload.adhikariPost, payload.purpose,
      payload.originalDate, payload.newDate,      payload.reason || '',
      now.toLocaleString('en-IN')
    ]);

    invalidateUser((payload.email || '').trim().toLowerCase());
    return { success: true };
  } catch(err) {
    return { success: false, message: err.message };
  }
}

// ------------------------------------------------------------
//  CANCEL / NO-CONDUCT MEETING
// ------------------------------------------------------------
function cancelMeeting(payload) {
  return withScriptLock_(function() { return cancelMeeting_(payload); });
}
function cancelMeeting_(payload) {
  try {
    var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
    var tz    = Session.getScriptTimeZone();
    var now   = new Date();
    var sheet = ss.getSheetByName(MEETINGS_SHEET);
    if (!sheet) return { success: false, message: 'Sheet not found.' };

    // Find the row
    var data   = sheet.getDataRange().getValues();
    var rowData = null, rowIdx = -1;
    for (var i = 1; i < data.length; i++) {
      if ((data[i][0] || '').toString() === payload.meetingId) {
        rowData = data[i]; rowIdx = i; break;
      }
    }
    if (!rowData) return { success: false, message: 'Meeting not found.' };
    if (!getEmployeeByEmail((rowData[4] || '').toString().trim().toLowerCase())) {
      return { success: false, message: 'ACCESS_REVOKED' };
    }
    // Already recorded as not held: the same request again. Nothing to write.
    if ((rowData[13] || '').toString().trim() === 'Cancelled') return { success: true, already: true };

    // Save to Cancelled Meetings sheet
    var cSheet = ss.getSheetByName(CANCELLED_SHEET);
    if (!cSheet) {
      cSheet = ss.insertSheet(CANCELLED_SHEET);
      var ch = ['Meeting ID','District','Employee Name','Post','Email',
                'Meeting Date','Meeting Time','Duration','Meeting Type',
                'Stakeholder Name','Stakeholder Post','Meeting Purpose','Meeting Agenda',
                'Colleague Name','Colleague Post',
                'Reason','Cancelled At'];
      cSheet.appendRow(ch);
      cSheet.getRange(1,1,1,ch.length).setBackground('#DC2626').setFontColor('#fff').setFontWeight('bold');
      cSheet.setFrozenRows(1);
    }

    var rawDate     = rowData[5];
    var meetingDate = fmtDateVal(rawDate);
    var meetingTime = fmtTimeVal(rowData[6]);

    cSheet.appendRow([
      (rowData[0]  || '').toString(),  // Meeting ID
      (rowData[1]  || '').toString(),  // District
      (rowData[2]  || '').toString(),  // Employee Name
      (rowData[3]  || '').toString(),  // Post
      (rowData[4]  || '').toString(),  // Email
      meetingDate,                     // Meeting Date
      meetingTime,                     // Meeting Time
      (rowData[7]  || '').toString(),  // Duration
      (rowData[8]  || '').toString(),  // Meeting Type
      (rowData[9]  || '').toString(),  // Stakeholder Name
      (rowData[10] || '').toString(),  // Stakeholder Post
      (rowData[11] || '').toString(),  // Meeting Purpose
      (rowData[12] || '').toString(),  // Meeting Agenda
      (rowData[17] || '').toString(),  // Colleague Name
      (rowData[18] || '').toString(),  // Colleague Post
      payload.reason || '',            // Reason
      now.toLocaleString('en-IN')      // Cancelled At
    ]);

    // Update status in Plan Meetings to "Cancelled" - NEVER delete, keeps master ledger intact for dashboard reporting
    sheet.getRange(rowIdx + 1, 14).setValue('Cancelled');
    calEventDrop_(rowData[COL_CAL_EVENT - 1]);   // not held: off the officer's calendar

    invalidateUser((payload.email || '').trim().toLowerCase());
    return { success: true };
  } catch(err) {
    return { success: false, message: err.message };
  }
}

// ------------------------------------------------------------
//  DELETE MEETING
// ------------------------------------------------------------
// Everyone may delete a meeting of their own that has not been held (12 Oct
// 2026, Field included). The row goes to the "Deleted Meetings" tab first,
// with who deleted it and when, so the record that kept Field out of this
// (a meeting made and then deleted) is still there.
var DELETED_SHEET = 'Deleted Meetings';
// A deleted meeting, follow-ups included, kept showing in Manage Meetings,
// the district lists and the portal for up to fifteen minutes, and stayed on
// the officer's calendar for good: this was the one write that cleared no
// cache and left the calendar alone (team feedback, 6 Oct 2026). It also had
// no lock, and anyone allowed to delete could name any meeting. Now it takes
// the lock, deletes only the person's own meeting (State: any), removes the
// calendar event and clears every list the meeting was in.
function deleteMeeting(meetingId, email) {
  return withScriptLock_(function() { return deleteMeeting_(meetingId, email); });
}
function deleteMeeting_(meetingId, email) {
  try {
    meetingId = (meetingId || '').toString().trim();
    email     = (email || '').toString().trim().toLowerCase();
    var emp  = email ? getEmployeeByEmail(email) : null;
    if (!emp) return { success: false, message: 'ACCESS_REVOKED' };
    var role = emp.role ? emp.role.toString().trim().toLowerCase() : '';
    var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName(MEETINGS_SHEET);
    if (!sheet) return { success: false, message: 'Sheet not found.' };
    var data = sheet.getDataRange().getValues();
    for (var i = 1; i < data.length; i++) {
      if ((data[i][0] || '').toString() === meetingId) {
        var owner = (data[i][4] || '').toString().trim().toLowerCase();
        if (owner !== email && role !== 'state') {
          return { success: false, message: 'You can delete only your own meetings.' };
        }
        if (!EDITABLE_STATUSES[(data[i][13] || '').toString().trim()]) {
          return { success: false, message: 'Only a meeting that has not been held yet can be deleted.' };
        }
        var eventId = data[i][COL_CAL_EVENT - 1], district = (data[i][1] || '').toString().trim();
        var del = ss.getSheetByName(DELETED_SHEET);
        if (!del) {
          del = ss.insertSheet(DELETED_SHEET);
          del.appendRow(['Meeting ID','District','Employee Name','Email','Meeting Date','Meeting Time','Meeting Type',
                         'Stakeholder Name','Stakeholder Post','Meeting Purpose','Status','Deleted By','Deleted At']);
        }
        del.appendRow([data[i][0], data[i][1], data[i][2], data[i][4], fmtDateVal(data[i][5]), fmtTimeVal(data[i][6]), data[i][8],
                       data[i][9], data[i][10], data[i][11], data[i][13], email, new Date().toLocaleString('en-IN')]);
        sheet.deleteRow(i + 1);
        calEventDrop_(eventId);
        invalidateUser(owner, district);
        if (email !== owner) invalidateUser(email);
        return { success: true };
      }
    }
    return { success: false, message: 'Meeting not found.' };
  } catch(err) {
    return { success: false, message: err.message };
  }
}

// ── Edit a meeting not yet held (12 Oct 2026) ─────────────────────────────
// Everything the plan form asks can be changed while the meeting is Planned,
// Follow-up or Postponed; the id, the officer and the status stay. Own
// meetings only (State: any). The calendar event is taken down and the hourly
// sync makes it again with the new details, and a colleague added here gets
// the invitation the others had when it was planned.
var EDITABLE_STATUSES = { '': 1, 'Planned': 1, 'Follow-up': 1, 'Postponed': 1 };
function updateMeeting(session, data) {
  return withScriptLock_(function() { return updateMeeting_(session, data); });
}
function updateMeeting_(session, data) {
  try {
    var email = (session && session.email || '').toString().trim().toLowerCase();
    if (!email || !getEmployeeByEmail(email)) return { success: false, message: 'ACCESS_REVOKED' };
    var id = (data.meetingId || '').toString().trim();
    var req = [];
    if (!id) req.push('meeting id');
    if (!(data.meetingDate  || '').toString().trim()) req.push('date');
    if (!(data.adhikariName || '').toString().trim()) req.push('stakeholder name');
    if (!(data.adhikariPost || '').toString().trim()) req.push('stakeholder post');
    if (!(data.purpose      || '').toString().trim()) req.push('purpose');
    if (req.length) return { success: false, message: 'BODY_MISSING', missing: req };
    var sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(MEETINGS_SHEET);
    if (!sheet) return { success: false, message: 'Meetings sheet not found.' };
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if ((rows[i][0] || '').toString().trim() !== id) continue;
      var r = rows[i], owner = (r[4] || '').toString().trim().toLowerCase();
      if (owner !== email && (session.role || '').toString() !== 'State') {
        return { success: false, message: 'You can edit only your own meetings.' };
      }
      if (!EDITABLE_STATUSES[(r[13] || '').toString().trim()]) {
        return { success: false, message: 'Only a meeting that has not been held yet can be edited.' };
      }
      // The one-day-back limit applies to a new date, so an overdue meeting's
      // agenda can still be corrected without moving it.
      if (dayKey_(r[5]) !== (data.meetingDate || '').toString().trim() && !planDateAllowed_(data.meetingDate)) {
        return { success: false, message: PLAN_DATE_MSG };
      }
      var at = i + 1, oldDistrict = (r[1] || '').toString().trim();
      var district = officialDistrict_(data.district || oldDistrict);
      var put = function(col, v) { sheet.getRange(at, col).setValue(v); };
      put(2, district);
      put(6, data.meetingDate);
      sheet.getRange(at, 7).setNumberFormat('@'); put(7, data.meetingTime || '');   // time kept as text
      put(8, data.duration || '');
      put(9, meetingTypeOf_(data.meetingType));
      put(10, data.adhikariName); put(11, data.adhikariPost);
      put(12, data.purpose);      put(13, data.agenda || '');
      put(18, data.colleagueName || ''); put(19, data.colleaguePost || '');
      put(COL_PLAN_SKBLOCK, data.adhikariBlock || '');
      put(COL_PLAN_DEPT, data.department || '');
      calEventDrop_(r[COL_CAL_EVENT - 1]); put(COL_CAL_EVENT, '');
      var before = {};
      colleagueNames_(r[17]).forEach(function(nm) { before[nm.toLowerCase()] = 1; });
      var mail = {};
      for (var k in data) mail[k] = data[k];
      mail.district = district; mail.email = owner;
      mail.employeeName = (r[2] || '').toString(); mail.designation = (r[3] || '').toString();
      colleagueNames_(data.colleagueName).forEach(function(nm) {
        if (before[nm.toLowerCase()]) return;
        try { sendColleagueNotificationTo_(mail, id, nm); } catch (me) { /* a mail must not fail the edit */ }
      });
      invalidateUser(owner, district);
      if (normDist_(oldDistrict) !== normDist_(district)) invalidateUser(owner, oldDistrict);
      if (owner !== email) invalidateUser(email);
      return { success: true, meetingId: id };
    }
    return { success: false, message: 'Meeting not found.' };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

