function EMP_add_now() {
  var n = empAddPending_();
  Logger.log(n + ' new row(s) added to ' + EMPLOYEE_SHEET + '. Done so far: ' +
             (PropertiesService.getScriptProperties().getProperty('EMP_ADDED') || '{}'));
  return n;
}

// Editor helper, read only: what the code sees for a person, straight from the
// sheet. Run it from the editor with nothing passed (the Run button cannot pass
// anything) and it lists everyone who has charge of more than one district.
// Called with part of a name or an email, e.g. EMP_show('atul pandey'), it
// shows just that person.
// Shows role, zone and every district the person has charge of, and warns
// about any district written in a spelling nobody else's main district uses.
// That check exists because the District Meetings list matches the name
// exactly: "MAHARAJGANJ" in column H finds nothing, because everyone in that
// district, and every meeting there, is recorded as "MAHRAJGANJ".
function EMP_show(query) {
  var q = (query || '').toString().trim().toLowerCase();
  var map = empReadFromSheet_();
  if (!map) { Logger.log('Could not read the employee sheet right now. Run this again in a minute.'); return 0; }

  var known = {};   // every main-district spelling in use, upper case
  for (var k in map) { var d0 = (map[k].district || '').toString().trim().toUpperCase(); if (d0) known[d0] = 1; }
  STATE_EXTRA_DISTRICTS.forEach(function(d){ known[d.toUpperCase()] = 1; });

  var found = 0, NLc = String.fromCharCode(10), out = [];
  for (var em in map) {
    var e = map[em];
    if (q ? ((e.name || '').toLowerCase().indexOf(q) < 0 && em.indexOf(q) < 0)
          : (e.districts || []).length < 2) continue;
    found++;
    out.push('');
    out.push(e.name + '  <' + em + '>');
    out.push('   Role: ' + (e.role || '-') + '   Designation: ' + (e.designation || '-') + (e.zone ? '   Zone column: ' + e.zone : ''));
    out.push('   Districts (' + (e.districts || []).length + '): ' + (e.districts || []).join(' | '));
    (e.districts || []).forEach(function(d) {
      if (!known[(d || '').toString().trim().toUpperCase()]) {
        out.push('   WARNING "' + d + '": no one has this as their main district, so District Meetings will show 0 for it. Check the spelling.');
      }
    });
    if ((e.districts || []).length > 1) {
      out.push('   ' + (e.role === 'District' ? 'Gets one monthly report for all of these, and the district switcher after logging in again.'
                                               : 'Gets the district switcher after logging in again. Only the District role gets the monthly report.'));
    }
  }
  if (!found) out.push(q ? 'No one found for "' + query + '".' : 'No one has charge of more than one district.');
  else if (!q) out.unshift(found + ' person(s) with charge of more than one district:');
  Logger.log(out.join(NLc));
  return found;
}

// Editor helper: write one person into the sign-in copy WITHOUT opening the
// Sheet. For the case this was written in: the Sheets service is refusing the
// document, so EMP_refreshMirror() cannot run, and nobody can sign in because
// sign-in has to look the person up. This puts one known person in by hand so
// they are not locked out. It adds to the copy, it does not replace it, and the
// hourly refresh overwrites the lot with the real sheet as soon as Sheets is
// answering again. Nothing here grants anything the sheet does not already say.
function EMP_seedOne(email, name, role, district, designation, zone) {
  email = (email || '').toString().trim().toLowerCase();
  if (!email) { Logger.log('Pass an email.'); return 0; }
  var map = empMirrorRead_() || {};
  map[email] = {
    district:    (district || '').toString().trim(),
    districts:   (district || '').toString().trim() ? [(district || '').toString().trim()] : [],
    block:       '',
    name:        (name || email.split('@')[0]).toString().trim(),
    designation: (designation || role || '').toString().trim(),
    email:       email,
    role:        normalizeRole_(role || 'State'),
    zone:        (zone || '').toString().trim()
  };
  var chunks = empMirrorWrite_(map);
  var n = 0; for (var k in map) n++;
  Logger.log('Seeded ' + email + String.fromCharCode(10) +
             JSON.stringify(map[email]) + String.fromCharCode(10) +
             'Copy now holds ' + n + ' person(s) in ' + chunks + ' chunk(s). Sign-in will use this.');
  return n;
}

// ── Employee_DB names to the official record (12 Oct 2026) ───────────────
// Editor helpers, for Alok ("khud sahi kar do"). EMP_fixNames_preview() only
// writes the list of changes to the log; EMP_fixNames_apply() makes them,
// then refreshes the sign-in copy and clears the caches. Both look at the
// sheet as it is now and match by value, never by row number, and a second
// run finds nothing left to do.
//   District (A) and Additional Districts (H): the official name, so
//   BALOTARA becomes BALOTRA and JALOR becomes JALORE.
//   Block (B): only the spellings checked against the official record, and
//   only for someone in that district. Anything else that does not match the
//   record is listed for the team, never guessed.
var EMP_BLOCK_FIXES = {
  'JAISALMER|FATHEGARH':   'FATEHGARH',
  'JALORE|SAYALA':         'SAYLA',
  'JHALAWAR|MANOHARTHANA': 'MANOHAR THANA',
  'JHALAWAR|JHALARAPATAN': 'JHALRAPATAN',
  'RAJSAMAND|DELWADA':     'DELWARA',
  'UDAIPUR|PHALASIYA':     'PHALASIYAN',
  'UDAIPUR|RISHABHDEV':    'RISHABHDEO',
  'UDAIPUR|KURABAD':       'KURABAR'
};
function EMP_fixNames_preview() { return empFixNames_(false); }
function EMP_fixNames_apply()   { return empFixNames_(true); }
function empFixNames_(apply) {
  var ws = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(EMPLOYEE_SHEET);
  if (!ws) { Logger.log('Employee_DB not found.'); return 0; }
  var data = ws.getDataRange().getValues(), NLc = String.fromCharCode(10);
  var changes = [], leftover = [];
  function list(v) { return (v || '').toString().split(',').map(function(x) { return x.trim(); }).filter(String); }
  for (var i = 1; i < data.length; i++) {
    var name = (data[i][2] || '').toString().trim();
    if (!name) continue;
    var dOld = (data[i][0] || '').toString().trim(), dNew = officialDistrict_(dOld);
    if (dOld && dNew !== dOld) changes.push({ r: i + 1, c: 1, who: name, col: 'District', from: dOld, to: dNew });
    var hOld = (data[i][7] || '').toString().trim();
    var hNew = list(hOld).map(officialDistrict_).join(', ');
    if (hOld && hNew !== hOld && list(hOld).join(', ') !== hNew) changes.push({ r: i + 1, c: 8, who: name, col: 'Additional Districts', from: hOld, to: hNew });
    // the person's districts, official names, for the block check
    var mine = [dNew].concat(list(hOld).map(officialDistrict_)).filter(String);
    var bOld = (data[i][1] || '').toString().trim();
    var bNew = list(bOld).map(function(b) {
      var B = b.toUpperCase();
      for (var k = 0; k < mine.length; k++) {
        var fix = EMP_BLOCK_FIXES[mine[k] + '|' + B];
        if (fix) return fix;
      }
      var known = mine.some(function(d) { return (RJ_DISTRICT_BLOCKS[d] || []).indexOf(B) >= 0; });
      if (!known) leftover.push(name + ' | ' + (mine.join(' + ') || '(no district)') + ' | block ' + b);
      return b;
    }).join(', ');
    if (bOld && bNew !== list(bOld).join(', ')) changes.push({ r: i + 1, c: 2, who: name, col: 'Block', from: bOld, to: bNew });
  }
  var out = [(apply ? 'CHANGED ' : 'WOULD CHANGE ') + changes.length + ' cell(s) in Employee_DB:'];
  changes.forEach(function(x) { out.push('   row ' + x.r + '  ' + x.who + '  ' + x.col + ': "' + x.from + '" -> "' + x.to + '"'); });
  out.push('');
  out.push('Not in the official record for the person\'s district(s), left as they are for the team (' + leftover.length + '):');
  leftover.forEach(function(x) { out.push('   ' + x); });
  if (apply && changes.length) {
    changes.forEach(function(x) { ws.getRange(x.r, x.c).setValue(x.to); });
    SpreadsheetApp.flush();
    try { EMP_refreshMirror(); } catch (e) { out.push('Sign-in copy not refreshed: ' + e.message + '. Run EMP_refreshMirror() once.'); }
    try { CACHE_clearAll(); } catch (e2) {}
    out.push('');
    out.push('Sign-in copy refreshed and caches cleared. People in the renamed districts see the new name after their next sign-in.');
  } else if (!apply) {
    out.push('');
    out.push('Nothing was written. Run EMP_fixNames_apply() to make these changes.');
  }
  Logger.log(out.join(NLc));
  return changes.length;
}

// ── Removing a held meeting altogether (21 Nov 2026) ─────────────────────
// The app deletes only meetings not yet held. When the team asks for a held
// one to go (an orientation meeting made while learning the app, say), its id
// goes in MTG_DELETE and the code is pushed. The hourly jobs run as the owner
// and remove it on their next run, so nobody has to run anything in the
// editor. Every row is copied to the Deleted Meetings tab first (with the
// whole row as JSON), follow-ups planned from it go too, its MoM document and
// Drive folder go to the Drive trash (recoverable for 30 days), the calendar
// event is taken down and the caches are cleared. Each id is done once
// (Script Property MTG_DELETED). MTG_delete_preview() shows what would go.
var MTG_DELETE = [
  { id: 'MTG-20261116-113044', why: 'Orientation meeting; Rajat Sharma asked for it to be deleted (21 Nov 2026)' }
];
function MTG_delete_preview() {
  return MTG_DELETE.map(function(c) { var r = mtgDelete_(c, false); Logger.log(r.log); return r; });
}
function mtgDeletePending_() {
  if (!MTG_DELETE.length) return 0;
  var props = PropertiesService.getScriptProperties(), done = {}, n = 0;
  try { done = JSON.parse(props.getProperty('MTG_DELETED') || '{}') || {}; } catch (e) { done = {}; }
  MTG_DELETE.forEach(function(c) {
    var id = (c && c.id || '').toString().trim();
    if (!id || done[id]) return;
    var res = withScriptLock_(function() { return mtgDelete_(c, true); });
    if (!res || res.error) return;   // tried again on the next run
    done[id] = { at: new Date().toISOString(), rows: res.rows, files: res.files, log: (res.log || '').substring(0, 1500) };
    n++;
  });
  if (n) props.setProperty('MTG_DELETED', JSON.stringify(done));
  return n;
}
function mtgDelete_(cfg, apply) {
  var NLc = String.fromCharCode(10), id = (cfg && cfg.id || '').toString().trim();
  var out = [(apply ? 'DELETED' : 'WOULD DELETE') + ' meeting ' + id + (cfg && cfg.why ? ' (' + cfg.why + ')' : '') + ':'];
  if (!id) return { rows: 0, files: 0, log: 'No meeting id.' };
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var plan = ss.getSheetByName(MEETINGS_SHEET), pv = plan ? plan.getDataRange().getValues() : [];
    // the meeting, and every follow-up planned from it (Plan Meetings column U holds the parent's id)
    var ids = {}; ids[id] = 1;
    for (var round = 0; round < 3; round++) {
      for (var p = 1; p < pv.length; p++) {
        var pid = (pv[p][0] || '').toString().trim(), parent = (pv[p][20] || '').toString().trim();
        if (pid && parent && ids[parent] && !ids[pid]) { ids[pid] = 1; out.push('   follow-up ' + pid + ' was planned from ' + parent + ', it goes too'); }
      }
    }
    var docRe = /(?:\/d\/|[?&]id=)([-\w]{20,})/, folderRe = /folders\/([-\w]{20,})/;
    var hits = [], events = [], files = {}, owners = {}, places = {};
    [MEETINGS_SHEET, CONDUCTED_SHEET, POSTPONED_SHEET, CANCELLED_SHEET].forEach(function(tab) {
      var ws = ss.getSheetByName(tab);
      if (!ws) return;
      var rows = (tab === MEETINGS_SHEET) ? pv : ws.getDataRange().getValues();
      for (var i = rows.length - 1; i >= 1; i--) {   // bottom up, so the row numbers hold while deleting
        var r = rows[i], rid = (r[0] || '').toString().trim();
        if (!ids[rid]) continue;
        var main = (tab === MEETINGS_SHEET || tab === CONDUCTED_SHEET);
        var status = tab === CONDUCTED_SHEET ? 'Conducted' : tab === MEETINGS_SHEET ? (r[13] || 'Planned').toString() : tab;
        var email = ((main ? r[4] : tab === POSTPONED_SHEET ? r[3] : r[4]) || '').toString().trim().toLowerCase();
        hits.push({ ws: ws, tab: tab, row: i + 1, r: r, status: status, main: main, email: email });
        out.push('   ' + tab + ' row ' + (i + 1) + ': ' + rid + ' | ' + (main ? fmtDateVal(r[5]) : '') + ' | ' + (r[2] || '') +
                 (main ? ' | ' + (r[9] || '') + ' (' + (r[10] || '') + ')' : '') + ' | ' + status);
        if (email) { owners[email] = 1; places[email] = (r[1] || '').toString().trim(); }
        if (tab === MEETINGS_SHEET && r[COL_CAL_EVENT - 1]) events.push(r[COL_CAL_EVENT - 1]);
        if (tab === CONDUCTED_SHEET) {
          var mom = docRe.exec((r[17] || '').toString()); if (mom) files[mom[1]] = 'MoM document';
          ((r[21] || '').toString().split(/\s*,\s*/)).forEach(function(u) { var g = docRe.exec(u); if (g) files[g[1]] = 'Govt MoM PDF'; });
        }
      }
    });
    if (!hits.length) { out.push('   Not found in any meeting tab (already deleted?).'); return { rows: 0, files: 0, log: out.join(NLc) }; }

    // the meeting's own Drive folder: root / district / meeting id (photos, MoM, Govt MoM)
    var folders = [];
    try {
      var root = getRootMeetingsFolder(), seenD = {};
      hits.forEach(function(h) {
        var d = (h.r[1] || '').toString().trim() || 'General', rid = (h.r[0] || '').toString().trim();
        if (seenD[d + '|' + rid]) return; seenD[d + '|' + rid] = 1;
        var di = root.getFoldersByName(d);
        while (di.hasNext()) { var fi = di.next().getFoldersByName(rid); while (fi.hasNext()) folders.push(fi.next()); }
      });
    } catch (fe) { out.push('   Drive folder could not be looked up: ' + fe.message); }
    Object.keys(files).forEach(function(fid) { out.push('   ' + files[fid] + ' ' + fid + ' -> Drive trash'); });
    folders.forEach(function(f) { out.push('   Drive folder "' + f.getName() + '" -> Drive trash'); });
    if (events.length) out.push('   calendar event taken down');

    if (!apply) {
      out.push(''); out.push('Nothing was changed.');
      return { rows: hits.length, files: Object.keys(files).length + folders.length, log: out.join(NLc) };
    }

    // 1. keep a copy of every row
    var del = ss.getSheetByName(DELETED_SHEET);
    if (!del) {
      del = ss.insertSheet(DELETED_SHEET);
      del.appendRow(['Meeting ID','District','Employee Name','Email','Meeting Date','Meeting Time','Meeting Type',
                     'Stakeholder Name','Stakeholder Post','Meeting Purpose','Status','Deleted By','Deleted At']);
    }
    if (!(del.getRange(1, 14).getValue() || '').toString()) del.getRange(1, 14).setValue('Source Tab');
    if (!(del.getRange(1, 15).getValue() || '').toString()) del.getRange(1, 15).setValue('Full Row (JSON)');
    var by = 'Admin: ' + ((cfg.why || 'held meeting removed').toString()), at = new Date().toLocaleString('en-IN');
    hits.forEach(function(h) {
      var r = h.r;
      del.appendRow(h.main
        ? [r[0], r[1], r[2], r[4], fmtDateVal(r[5]), fmtTimeVal(r[6]), r[8], r[9], r[10], r[11], h.status, by, at, h.tab, JSON.stringify(r)]
        : [r[0], r[1], r[2], h.email, '', '', '', '', '', '', h.status, by, at, h.tab, JSON.stringify(r)]);
    });
    // 2. the rows themselves (collected bottom up per tab)
    hits.forEach(function(h) { h.ws.deleteRow(h.row); });
    // 3. Drive (trash, not gone) and the calendar
    var nFiles = 0;
    Object.keys(files).forEach(function(fid) { try { DriveApp.getFileById(fid).setTrashed(true); nFiles++; } catch (te) { out.push('   could not trash ' + fid + ': ' + te.message); } });
    folders.forEach(function(f) { try { f.setTrashed(true); nFiles++; } catch (te) { out.push('   could not trash folder: ' + te.message); } });
    events.forEach(function(ev) { calEventDrop_(ev); });
    try { SpreadsheetApp.flush(); } catch (fl) {}
    try { Object.keys(owners).forEach(function(em) { invalidateUser(em, places[em]); }); CACHE_clearAll(); } catch (ce) {}
    return { rows: hits.length, files: nFiles, log: out.join(NLc) };
  } catch (err) {
    return { error: err.message, rows: 0, files: 0, log: out.join(NLc) + NLc + 'ERROR ' + err.message };
  }
}

// ── Correcting a meeting already held (editor helpers, 5 Nov 2026) ───────
// The app edits only meetings not yet held, because a held one has its MoM.
// When the team asks for a held meeting to be corrected, set MTG_FIX and run
// MTG_fix_preview(), which changes nothing and logs what it finds, then
// MTG_fix_apply(). It covers the Plan and Conducted rows and the MoM document,
// and a second run finds nothing left to do.
var MTG_FIX = {
  id:   'MTG-20261023-143932',
  name: '',                             // Stakeholder Name; '' removes it
  post: 'District Education Officer',   // Stakeholder Post
  word: 'CEO', to: 'CDEO',              // in the notes and the MoM, whole word only
  // What the MoM says now. Needed when the sheet has already been corrected,
  // since the old name and post can then only come from here.
  oldName: 'Shiv lal dhakad', oldPost: 'Chief Block Education Officer/BEO'
};
function MTG_fix_preview() { return mtgFix_(MTG_FIX, false); }
function MTG_fix_apply()   { return mtgFix_(MTG_FIX, true); }
function mtgFix_(cfg, apply) {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), NLc = String.fromCharCode(10);
  var out = [(apply ? 'CHANGED' : 'WOULD CHANGE') + ' in meeting ' + cfg.id + ':'];
  var wordRe = new RegExp('\\b' + cfg.word + '\\b', 'g');
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&'); }
  var writes = [], oldName = cfg.oldName || '', oldPost = cfg.oldPost || '', momUrl = '', owner = '', district = '', found = 0;
  [MEETINGS_SHEET, CONDUCTED_SHEET].forEach(function(tab) {
    var ws = ss.getSheetByName(tab);
    if (!ws) return;
    var rows = ws.getDataRange().getValues(), head = rows[0] || [];
    for (var i = 1; i < rows.length; i++) {
      if ((rows[i][0] || '').toString().trim() !== cfg.id) continue;
      found++;
      var r = rows[i];
      if (r[9] && !cfg.oldName) oldName = r[9].toString().trim();
      if (r[10] && !cfg.oldPost) oldPost = r[10].toString().trim();
      owner = (r[4] || '').toString().trim().toLowerCase(); district = (r[1] || '').toString().trim();
      if (tab === CONDUCTED_SHEET) momUrl = (r[17] || '').toString().trim();
      var block = (tab === MEETINGS_SHEET ? r[COL_PLAN_SKBLOCK - 1] : r[COL_CON_SKBLOCK - 1]) || '';
      if (block) out.push('   ' + tab + ': Stakeholder Block is "' + block + '" (left as it is)');
      var set = function(c, val, label) {
        writes.push({ ws: ws, r: i + 1, c: c + 1, v: val });
        out.push('   ' + tab + ' row ' + (i + 1) + ' ' + label + ': "' + r[c] + '" -> "' + val + '"');
      };
      if ((r[9] || '').toString().trim() !== cfg.name) set(9, cfg.name, 'Stakeholder Name');
      if ((r[10] || '').toString().trim() !== cfg.post) set(10, cfg.post, 'Stakeholder Post');
      for (var c = 1; c < r.length; c++) {
        if (c === 9 || c === 10 || typeof r[c] !== 'string' || !r[c]) continue;
        var label = (head[c] || ('column ' + (c + 1))).toString();
        if (r[c].search(wordRe) >= 0) set(c, r[c].replace(wordRe, cfg.to), label);
        else if (/CBEO/.test(r[c])) out.push('   ' + tab + ' row ' + (i + 1) + ' ' + label + ' mentions CBEO (left as it is): "' + r[c].substring(0, 200) + '"');
        wordRe.lastIndex = 0;
        if (oldName && r[c].indexOf(oldName) >= 0) out.push('   ' + tab + ' row ' + (i + 1) + ' ' + label + ' still names ' + oldName + ' (left as it is)');
      }
    }
  });
  if (!found) { Logger.log('Meeting ' + cfg.id + ' not found.'); return 0; }

  // The MoM document: the file name, the official's line, the follow-up table, the notes
  // Saved as docs.google.com/open?id=... or .../document/d/.../edit
  var docId = (/(?:\/d\/|[?&]id=)([-\w]{20,})/.exec(momUrl) || [])[1], docChanges = 0;
  if (docId) {
    try {
      var doc = DocumentApp.openById(docId), body = doc.getBody(), text = body.getText();
      var newLine = (cfg.name || '-') + '   |   ' + cfg.post;
      var oldLine = (oldName || '-') + '   |   ' + oldPost;
      var oldWith = oldName + '   (' + oldPost + ')', newWith = cfg.name ? cfg.name + '   (' + cfg.post + ')' : cfg.post;
      var words = (text.match(wordRe) || []).length;
      var title = doc.getName(), newTitle = oldName ? title.replace(oldName, cfg.name || cfg.post) : title;
      if (oldLine !== newLine && text.indexOf(oldLine) >= 0) {
        out.push('   MoM: "' + oldLine + '" -> "' + newLine + '"'); docChanges++;
        if (apply) body.replaceText(esc(oldLine), newLine);
      }
      if (oldName && text.indexOf(oldWith) >= 0) {
        out.push('   MoM follow-up: "' + oldWith + '" -> "' + newWith + '"'); docChanges++;
        if (apply) body.replaceText(esc(oldWith), newWith);
      }
      if (words) {
        out.push('   MoM: ' + words + ' x ' + cfg.word + ' -> ' + cfg.to); docChanges++;
        if (apply) body.replaceText('\\b' + cfg.word + '\\b', cfg.to);
      }
      if (newTitle !== title) {
        out.push('   MoM file name: "' + title + '" -> "' + newTitle + '"'); docChanges++;
        if (apply) doc.setName(newTitle);
      }
      if (apply && docChanges) doc.saveAndClose();
    } catch (de) { out.push('   MoM could not be opened: ' + de.message); }
  } else {
    out.push('   No MoM document on this meeting.');
  }

  if (apply) {
    writes.forEach(function(w) { w.ws.getRange(w.r, w.c).setValue(w.v); });
    SpreadsheetApp.flush();
    try { invalidateUser(owner, district); CACHE_clearAll(); } catch (ce) {}
  } else {
    out.push(''); out.push('Nothing was written. Run MTG_fix_apply() to make these changes.');
  }
  if (!writes.length && !docChanges) out.push('   Nothing left to change.');
  Logger.log(out.join(NLc));
  return writes.length + docChanges;
}

