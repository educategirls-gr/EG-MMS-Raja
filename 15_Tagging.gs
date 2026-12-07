function tagOneMeeting_(d) {
  var note = (d.keyPoints||'').toString().trim();
  var out = { priority:'', flag:'', nextAction:'', escalate:false, category:'None', momSummary:'' };
  if (note) {
    var prompt = 'You are tagging a government-relations field meeting note (may be Hindi, English or mixed). Return STRICT JSON only, no markdown: '+
      '{"priority":"High|Medium|Low","flag":"Follow-up needed|Resolved|Blocked","nextAction":"one short action line in English","escalate":true|false,"category":"Document/Data request|Quality issue|Blocker|Resource needed|Commitment|None"}. '+
      'METHOD (read this first): read every sentence of the note to the end and decide from the FULL meaning of the sentence. Never react to a single keyword. Words like "block", "report", "issue", "problem", "pending" carry no meaning on their own. What matters is what the sentence says actually happened to that thing: was it done, asked for, refused, or is it just naming a place. Judge the sentence, not the word.\n'+
      'GLOSSARY (India, important): "block" (also "khand", "vikas khand", "panchayat samiti") is an administrative unit BELOW a district, and CBEO, ACBEO, BEO, CDPO, BDO (Vikas Adhikari) are block level officers or offices, PEEO a panchayat level one. A note saying the meeting was held in a block, at block level, in a named block, or with a block officer is an ordinary LOCATION detail. It NEVER means the work is blocked. '+
      'Use flag "Blocked" or category "Blocker" ONLY when the note actually describes work being stuck, refused, delayed, denied or obstructed. If in doubt, prefer "Follow-up needed".\n'+
      'COMPLETED vs PENDING (important): these notes are usually past tense Hinglish. "report submit ki", "jama kar di", "de di", "kar diya", "ho gaya", "bhej diya", "share kar diya" all mean the work is ALREADY DONE. Report that as a completed update: escalate false, flag "Resolved", category "None" unless something else is open. '+
      'Use escalate true, or a request category, ONLY when something is still OUTSTANDING right now: the officer is still asking for it, it was refused, or it is pending. Never turn a finished action into a fresh request.\n'+
      "Escalate true only for a real ask, request, quality issue, complaint, blocker or problem needing a senior's attention; a positive or normal update is false. Do not use em dashes.\n"+
      'NOTE: '+note+'\n(Purpose: '+(d.purpose||'')+'; Stakeholder: '+(d.stakeholder||'')+'; Type: '+(d.type||'')+')';
    var o = _parseJson_(callLLM(prompt));
    if (o) {
      out.priority=(o.priority||''); out.flag=(o.flag||''); out.nextAction=(o.nextAction||'');
      out.escalate=(o.escalate===true||o.escalate==='true'); out.category=(o.category||'None');
    }
  }
  if (d.govtMom && d.govtMom.toString().trim()) {
    out.momSummary = readGovtMomPdf_(d.govtMom.toString().split(/\s*,\s*/)[0]);
  }
  return out;
}

// Batch: tag conducted meetings that have no tag yet (limit per run to fit the 6-min cap).
function tagUntaggedMeetings(limit) {
  limit = limit || 15;
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), sh = ss.getSheetByName(CONDUCTED_SHEET);
  if (!sh) return { success:false, message:'No conducted sheet' };
  var data = sh.getDataRange().getValues();
  var done = 0, results = [];
  for (var i = 1; i < data.length && done < limit; i++) {
    if (!data[i][0]) continue;                                  // no meeting id
    if ((data[i][COL_TAG_AT-1]||'').toString().trim()) continue; // already tagged
    var keyPoints = (data[i][15]||'').toString().trim();
    var govtMom   = (data[i][21]||'').toString().trim();
    if (!keyPoints && !govtMom) continue;                       // nothing to read
    if (done) Utilities.sleep(1500);   // stay under the free-tier rate limit
    var t = tagOneMeeting_({ keyPoints:keyPoints, purpose:data[i][11], stakeholder:data[i][10], type:data[i][8], govtMom:govtMom });
    var r = i + 1;
    sh.getRange(r, COL_TAG_PRIORITY).setValue(t.priority);
    sh.getRange(r, COL_TAG_FLAG).setValue(t.flag);
    sh.getRange(r, COL_TAG_NEXT).setValue(t.nextAction);
    sh.getRange(r, COL_TAG_ESC).setValue(t.escalate ? 'Yes' : 'No');
    sh.getRange(r, COL_TAG_CAT).setValue(t.category);
    sh.getRange(r, COL_TAG_MOMSUM).setValue(t.momSummary);
    sh.getRange(r, COL_TAG_AT).setValue(new Date());
    done++;
    results.push(data[i][0] + ': ' + t.priority + '/' + t.flag + (t.escalate ? ' [ESCALATE: ' + t.category + ']' : '') + (t.momSummary ? ' +MoM' : ''));
  }
  try { cDel('reportData'); } catch(e){}
  Logger.log('Tagged ' + done + ' meeting(s).');
  Logger.log(results.join('\n'));
  return { success:true, tagged:done, details:results };
}

// Which meetings are currently marked Blocked/Blocker, and does the note even
// mention a block? The old prompt had no glossary, so an ordinary
// "meeting in X block" note could be read as work being obstructed.
// ------------------------------------------------------------
//  COMMITMENT EXTRACTION (dry run only, nothing is written yet)
//  Pulls out what a government official said they would do. Every
//  commitment must carry the exact sentence it came from, which makes an
//  invented one easy to catch: the quote simply will not be in the note.
// ------------------------------------------------------------
function extractCommitments_(d) {
  var note = (d.keyPoints || '').toString().trim();
  if (note.length < 25) return [];                 // nothing meaningful to read
  var prompt =
    'You are reading a note from a government relations field meeting in India. The note may be Hindi, English or mixed. '+
    'Find every COMMITMENT the government official made, meaning something they said they would do.\n'+
    'METHOD: read each sentence to the end and judge from its full meaning, never from a single keyword.\n'+
    'GLOSSARY: "block" (khand, panchayat samiti) is an administrative area in India, and CBEO, ACBEO, BEO, CDPO, BDO (Vikas Adhikari) are block level offices or officers, PEEO a panchayat level one. A block is a place. It never means something is obstructed.\n'+
    'ALREADY DONE vs STILL PROMISED: past tense such as "de di", "kar diya", "jaari kar diya", "submit ki", "bhej diya", "ho gaya" means the thing is ALREADY DONE, so it is NOT an open commitment. Only record what the official still has to do.\n'+
    'RULES:\n'+
    '1. Record a commitment ONLY when the note clearly says the official agreed, promised, assured, sanctioned or directed that something will be done. Never infer one from a general discussion or from a request our own team made.\n'+
    '2. Record it whenever the official names a SPECIFIC thing they will provide or do: a document, letter, permission, order, list, data, quantity, visit, instruction to a junior officer, or any named action. Record these readily.\n'+
    '   Leave out only a bare expression of goodwill with no specific thing attached, such as "assured full cooperation" or "call me if there is any problem", because nobody can ever tick those off.\n'+
    '3. For each commitment you MUST copy, word for word, the sentence from the note that shows it, into "evidence". If you cannot copy such a sentence, do not record that commitment.\n'+
    '4. Never invent a deadline. Leave "due" empty unless the note states one.\n'+
    '5. If the note truly contains no such promise, return an empty list.\n'+
    'Return STRICT JSON only, no markdown: {"commitments":[{"what":"one short line in English","by":"who promised, as written in the note","due":"as written, or empty","evidence":"exact sentence copied from the note"}]}\n'+
    'Do not use em dashes.\n'+
    'OFFICIAL: ' + (d.stakeholderName||'') + ' (' + (d.stakeholderPost||'') + '), ' + (d.district||'') + '\n'+
    'PURPOSE: ' + (d.purpose||'') + '\n'+
    'NOTE: ' + note;
  var o = _parseJson_(callLLM(prompt));
  var list = (o && Array.isArray(o.commitments)) ? o.commitments : [];
  var flat = note.toLowerCase().replace(/\s+/g, ' ');
  return list.map(function(c){
    var ev = (c.evidence || '').toString().trim();
    // Does the quote actually exist in the note? A hallucination fails this.
    var probe = ev.toLowerCase().replace(/\s+/g, ' ').substring(0, 45);
    return { what:(c.what||'').toString().trim(), by:(c.by||'').toString().trim(),
             due:(c.due||'').toString().trim(), evidence:ev,
             evidenceFound: (probe.length >= 12 && flat.indexOf(probe) >= 0) };
  }).filter(function(c){ return c.what; });
}

// Try the extractor on real meetings and PRINT the result. Writes nothing,
// changes nothing, so it is always safe to run.
function COMMIT_dryRun(limit) {
  limit = limit || 15;
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), sh = ss.getSheetByName(CONDUCTED_SHEET);
  if (!sh) return { success:false, message:'no conducted sheet' };
  var data = sh.getDataRange().getValues();

  // Take the meetings with the most substantial notes: that is where the
  // extractor has something to work with and where a mistake would matter.
  var cand = [];
  for (var i = 1; i < data.length; i++) {
    if (!data[i][0]) continue;
    var note = (data[i][15] || '').toString().trim();
    if (note.length < 25) continue;
    cand.push({ row:i+1, id:data[i][0], district:data[i][1], officer:data[i][2],
                stakeholderName:data[i][9], stakeholderPost:data[i][10],
                purpose:data[i][11], date:fmtDateVal(data[i][13]), keyPoints:note });
  }
  cand.sort(function(a,b){ return b.keyPoints.length - a.keyPoints.length; });
  var pick = cand.slice(0, limit);

  var out = [], totals = { meetings:0, found:0, evidenceOk:0, evidenceBad:0, none:0 };
  pick.forEach(function(m, idx){
    if (idx) Utilities.sleep(1500);                // stay under the rate limit
    var cs = extractCommitments_(m);
    totals.meetings++;
    if (!cs.length) totals.none++;
    cs.forEach(function(c){
      totals.found++;
      if (c.evidenceFound) totals.evidenceOk++; else totals.evidenceBad++;
    });
    out.push({ date:m.date, district:m.district, officer:m.officer,
               official:m.stakeholderName + ' (' + m.stakeholderPost + ')',
               noteLength:m.keyPoints.length,
               note:m.keyPoints.substring(0, 220),
               commitments: cs.length ? cs : '(none found)' });
  });

  var res = { summary:totals, results:out };
  Logger.log(JSON.stringify(res, null, 2));
  return res;
}

// ------------------------------------------------------------
//  NOTE QUALITY
//  Counts only, never the text itself, so this can be read and shared
//  without exposing what was written in any meeting.
// ------------------------------------------------------------
// Find rows in Plan Meetings that render as a blank line in Manage Meetings:
// no id, or an id with the core fields missing. Reads only, writes nothing.
// Editor helper: rows that look like one plan saved more than once (same officer,
// official, date and purpose). Reports only, it deletes nothing; remove the extras
// from Manage Meetings so the app keeps its own record straight.
// Editor helper: meeting ids written more than once into the Conducted sheet.
// These are the old duplicate-conduct rows, from before conductMeeting refused a
// second record. Reports only. Delete the row holding the weaker note and keep
// the real one.
// Editor helper: every row any sheet holds for one meeting, with its row number.
// Before deleting anything, this is how you confirm you are looking at the right
// sheet and the right row. Row numbers are per sheet: row 127 of Conducted
// Meetings is a different meeting from row 127 of Plan Meetings.
//   MTG_trace('MTG-20260807-195551')
function MTG_trace(meetingId) {
  var want = (meetingId || '').toString().trim().toUpperCase();
  if (!want) return 'Pass a meeting id, e.g. MTG_trace("MTG-20260807-195551")';
  var ss  = SpreadsheetApp.openById(SPREADSHEET_ID);
  var log = ['Tracing ' + want, ''];
  [MEETINGS_SHEET, CONDUCTED_SHEET, POSTPONED_SHEET, CANCELLED_SHEET].forEach(function(name) {
    var sh = ss.getSheetByName(name);
    if (!sh) { log.push(name + '  -  sheet not found'); log.push(''); return; }
    var d = sh.getDataRange().getValues(), hits = 0;
    for (var i = 1; i < d.length; i++) {
      if ((d[i][0] || '').toString().trim().toUpperCase() !== want) continue;
      hits++;
      log.push(name + '   ROW ' + (i + 1));
      log.push('     district: ' + (d[i][1] || '') + '    officer: ' + (d[i][2] || ''));
      log.push('     official: ' + (d[i][9] || '') + '    purpose: ' + (d[i][11] || ''));
      if (name === MEETINGS_SHEET) {
        log.push('     status:   ' + (d[i][13] || '(blank)') + '    planned for: ' + (d[i][5] || ''));
      }
      if (name === CONDUCTED_SHEET) {
        log.push('     conducted on: ' + (d[i][13] || '') + '    filed at: ' + (d[i][20] || ''));
        log.push('     note: ' + (d[i][15] || '').toString().replace(/\s+/g, ' ').slice(0, 120));
      }
      log.push('');
    }
    if (!hits) { log.push(name + '  -  not present'); log.push(''); }
  });
  Logger.log(log.join(String.fromCharCode(10)));
  return 'done';
}

// Editor helper: clears the exact copies out of the Conducted sheet.
//
// CONDUCT_cleanDupes()          shows what it would do, changes nothing
// CONDUCT_cleanDupes('DELETE')  actually deletes
//
// It only removes a row whose note is character for character the same as
// another row for the same meeting, so nothing anyone actually wrote is lost.
// Where two rows for one meeting hold genuinely different notes it deletes
// neither and says so: choosing which account of a meeting is the real one is
// not a decision code should make. Deletes from the bottom up, so the row
// numbers above each deletion stay valid while it works.
function CONDUCT_cleanDupes(confirm) {
  var sh = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(CONDUCTED_SHEET);
  if (!sh) return 'No conducted sheet';
  var rows = sh.getDataRange().getValues();
  var groups = {};
  for (var i = 1; i < rows.length; i++) {
    var id = (rows[i][0] || '').toString().trim();
    if (!id) continue;
    if (!groups[id]) groups[id] = [];
    groups[id].push({ row: i + 1, note: (rows[i][15] || '').toString().trim().replace(/\s+/g, ' ') });
  }

  var copies = [], log = [], yours = 0;
  for (var id2 in groups) {
    var g = groups[id2];
    if (g.length < 2) continue;
    var kept = {}, distinct = [];
    for (var j = 0; j < g.length; j++) {
      if (kept[g[j].note]) { copies.push(g[j]); continue; }
      kept[g[j].note] = 1;
      distinct.push(g[j]);
    }
    if (distinct.length > 1) {
      yours++;
      log.push(id2 + '  -  ' + distinct.length + ' different notes, this one is your call:');
      for (var k = 0; k < distinct.length; k++) {
        log.push('     row ' + distinct[k].row + '   ' + distinct[k].note.slice(0, 100));
      }
      log.push('');
    }
  }

  copies.sort(function(a, b) { return a.row - b.row; });
  log.push('Exact copies, safe to remove: ' + copies.length);
  for (var c = 0; c < copies.length; c++) {
    log.push('     row ' + copies[c].row + '   ' + copies[c].note.slice(0, 70));
  }
  log.push('');

  if (confirm === 'DELETE') {
    for (var dI = copies.length - 1; dI >= 0; dI--) sh.deleteRow(copies[dI].row);
    cDel('reportData', 'stateMtg_all');
    log.push('DELETED ' + copies.length + ' rows. Caches cleared.');
    log.push(yours + ' meeting(s) still need you to pick which note to keep.');
  } else {
    log.push('Preview only, nothing was deleted.');
    log.push('Run CONDUCT_cleanDupes("DELETE") to remove the ' + copies.length + ' exact copies.');
  }
  Logger.log(log.join(String.fromCharCode(10)));
  return copies.length;
}

function CONDUCT_findDupes() {
  var sh = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(CONDUCTED_SHEET);
  if (!sh) return 0;
  var rows = sh.getDataRange().getValues();
  var seen = {}, out = [], extra = 0;
  for (var i = 1; i < rows.length; i++) {
    var id = (rows[i][0] || '').toString().trim();
    if (!id) continue;
    if (!seen[id]) { seen[id] = []; }
    seen[id].push({ row: i + 1, note: (rows[i][15] || '').toString().slice(0, 70) });
  }
  for (var k in seen) {
    if (seen[k].length < 2) continue;
    extra += seen[k].length - 1;
    out.push(k + '  (' + seen[k].length + ' rows)');
    seen[k].forEach(function(x) { out.push('     row ' + x.row + '   ' + x.note); });
  }
  Logger.log(out.length ? out.join('\n') : 'No duplicate conducted rows found.');
  Logger.log('Extra rows beyond one per meeting: ' + extra);
  return extra;
}

function PLAN_findDupes() {
  var sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(MEETINGS_SHEET);
  var rows  = sheet.getDataRange().getValues();
  var groups = {};
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (!(r[0] || '').toString().trim()) continue;
    var k = [(r[4] || '').toString().trim().toLowerCase(),
             fmtDateVal(r[5]),
             (r[9] || '').toString().trim().toLowerCase(),
             (r[11] || '').toString().trim().toLowerCase()].join('|');
    if (!groups[k]) groups[k] = [];
    groups[k].push({ row: i + 1, id: (r[0] || '').toString().trim(), status: (r[13] || '').toString().trim() });
  }
  var out = [], total = 0;
  for (var g in groups) {
    if (groups[g].length < 2) continue;
    total += groups[g].length - 1;
    var p = g.split('|');
    out.push(p[2] + '  |  ' + p[1] + '  |  ' + p[0] + '  |  ' + p[3]);
    groups[g].forEach(function(x) { out.push('     row ' + x.row + '   ' + x.id + '   ' + x.status); });
  }
  Logger.log(out.length ? out.join('\n') : 'No duplicate plans found.');
  Logger.log('Extra rows beyond one per meeting: ' + total);
  return total;
}

function PLAN_findBlank() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), sh = ss.getSheetByName(MEETINGS_SHEET);
  if (!sh) return { success:false, message:'no plan sheet' };
  var data = sh.getDataRange().getValues();
  var bad = [];
  for (var i = 1; i < data.length; i++) {
    var id = (data[i][0] || '').toString().trim();
    var dist = (data[i][1] || '').toString().trim();
    var email = (data[i][4] || '').toString().trim();
    var date = (data[i][5] || '').toString().trim();
    var name = (data[i][9] || '').toString().trim();
    var status = (data[i][13] || '').toString().trim();
    var filled = data[i].filter(function(c){ return (c || '').toString().trim(); }).length;
    if (!id || !dist || !date || !name) {
      bad.push({ sheetRow:i + 1, id:id || '(none)', district:dist || '(none)',
                 email:email || '(none)', date:date || '(none)', stakeholder:name || '(none)',
                 status:status || '(none)', nonEmptyCells:filled });
    }
  }
  var res = { totalRows: data.length - 1, columnsInSheet: data[0].length, suspectRows: bad.length, rows: bad };
  Logger.log(JSON.stringify(res, null, 2));
  return res;
}

// Remove the half rows PLAN_findBlank lists: a meeting id and the session
// fields, but no date and no stakeholder, so nothing was ever really planned.
// Deletes bottom up so the row numbers stay valid while it works. Run
// PLAN_findBlank first and read what it found.
function PLAN_deleteBlank() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), sh = ss.getSheetByName(MEETINGS_SHEET);
  if (!sh) return { success:false, message:'no plan sheet' };
  var data = sh.getDataRange().getValues();
  var kill = [];
  for (var i = 1; i < data.length; i++) {
    if (!(data[i][0] || '').toString().trim()) continue;              // keep truly empty lines alone
    var date = (data[i][5] || '').toString().trim();
    var name = (data[i][9] || '').toString().trim();
    var status = (data[i][13] || '').toString().trim();
    // Only ever the never-started ones: no date, no stakeholder, still Planned.
    if (!date && !name && status === 'Planned') kill.push({ row:i + 1, id:data[i][0] });
  }
  for (var k = kill.length - 1; k >= 0; k--) sh.deleteRow(kill[k].row);
  try { cDel('reportData'); } catch(e){}
  Logger.log('Deleted ' + kill.length + ' half rows: ' + kill.map(function(x){ return x.id; }).join(', '));
  return { deleted: kill.length, rows: kill };
}

function NOTE_quality() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), sh = ss.getSheetByName(CONDUCTED_SHEET);
  if (!sh) return { success:false, message:'no conducted sheet' };
  var data = sh.getDataRange().getValues();

  function bucket(n) {
    return n === 0 ? '0 empty' : n < 30 ? '1 under 30' : n < 80 ? '2 30 to 79' :
           n < 200 ? '3 80 to 199' : n < 500 ? '4 200 to 499' : '5 500 plus';
  }
  var kp = {}, ag = {}, byOfficer = {}, seen = {}, dupes = 0, dupOfficers = {};
  var total = 0, kpSum = 0;

  for (var i = 1; i < data.length; i++) {
    if (!data[i][0]) continue;
    total++;
    var officer = (data[i][2] || '?').toString().trim();
    var note = (data[i][15] || '').toString().trim();
    var agenda = (data[i][12] || '').toString().trim();
    kp[bucket(note.length)] = (kp[bucket(note.length)] || 0) + 1;
    ag[bucket(agenda.length)] = (ag[bucket(agenda.length)] || 0) + 1;
    kpSum += note.length;

    var o = byOfficer[officer] || (byOfficer[officer] = { meetings:0, totalChars:0, thin:0 });
    o.meetings++; o.totalChars += note.length;
    if (note.length < 80) o.thin++;

    // the same note text reused across meetings, which a length rule cannot catch
    if (note.length >= 40) {
      var k = note.toLowerCase().replace(/\s+/g, ' ').substring(0, 160);
      if (seen[k]) { dupes++; dupOfficers[officer] = (dupOfficers[officer] || 0) + 1; }
      else seen[k] = 1;
    }
  }

  var officers = Object.keys(byOfficer).map(function(n){
    var o = byOfficer[n];
    return { officer:n, meetings:o.meetings, avgChars:Math.round(o.totalChars / o.meetings), thinNotes:o.thin };
  }).sort(function(a,b){ return a.avgChars - b.avgChars; });

  var res = {
    conductedMeetings: total,
    avgKeyPointsChars: total ? Math.round(kpSum / total) : 0,
    keyPointsLengths: kp,
    agendaLengths: ag,
    repeatedNotes: dupes,
    repeatedNotesByOfficer: dupOfficers,
    shortestWriters: officers.slice(0, 10),
    longestWriters: officers.slice(-5).reverse()
  };
  Logger.log(JSON.stringify(res, null, 2));
  return res;
}

// Would a keyword rule ("urgent", "immediately", "denied" -> Priority High) do
// the job the model is doing? Read only, writes nothing. It scores the keyword
// rule against the tags already on the sheet and, more usefully, prints the
// notes where the keyword fires but the model disagreed, because a false
// positive is something you have to read to judge. Counts alone cannot settle
// it. See tagOneMeeting_, whose prompt says in as many words: never react to a
// single keyword.
function NOTE_keywordCheck() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), sh = ss.getSheetByName(CONDUCTED_SHEET);
  if (!sh) return { success:false, message:'no conducted sheet' };
  var data = sh.getDataRange().getValues();

  // Latin terms are matched on word boundaries so "blocked" cannot be found
  // inside "block", which in these notes is a place, not a problem.
  var WORD = ['urgent','urgently','immediately','immediate','denied','deny',
              'refused','refuse','rejected','reject','delayed','pending',
              'blocked','objection','complaint','turant','jaldi','inkar',
              'mana','lambit','dikkat','samasya'];
  // Devanagari has no useful word boundary in this regex engine, so substring.
  var SUB  = ['तत्काल','शीघ्र','अविलम्ब','मना','इनकार','अस्वीकार',
              'लंबित','विलंब','समस्या','आपत्ति','शिकायत'];

  // Whole words only, by splitting on anything that is not a letter or a
  // digit: "blocked" must not be found inside "block", which in these notes
  // is a place and not a problem. Devanagari is matched as a substring
  // because it does not sit inside that Latin word split.
  function hits(note) {
    var low = ' ' + note.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
    var found = [];
    for (var w = 0; w < WORD.length; w++) {
      if (low.indexOf(' ' + WORD[w] + ' ') !== -1) found.push(WORD[w]);
    }
    for (var d = 0; d < SUB.length; d++) {
      if (note.indexOf(SUB[d]) !== -1) found.push(SUB[d]);
    }
    return found;
  }
  function around(note, term) {
    var i = note.toLowerCase().indexOf(term.toLowerCase());
    if (i < 0) i = note.indexOf(term);
    if (i < 0) return note.substring(0, 110);
    return (i > 40 ? '...' : '') + note.substring(Math.max(0, i - 40), i + 70) + '...';
  }

  var perWord = {}, tagged = 0, kwAny = 0, aiHigh = 0;
  var kwAndHigh = 0, kwNotHigh = 0, highNoKw = 0;
  var wouldPromote = [], wouldMiss = [];

  for (var i = 1; i < data.length; i++) {
    if (!data[i][0]) continue;
    var note = (data[i][15] || '').toString().trim();
    if (!note) continue;
    var prio = (data[i][COL_TAG_PRIORITY-1] || '').toString().trim();
    if (!prio) continue;                      // untagged, nothing to compare against
    tagged++;
    var found = hits(note), isHigh = (prio === 'High');
    if (isHigh) aiHigh++;

    for (var f = 0; f < found.length; f++) {
      var w = perWord[found[f]] || (perWord[found[f]] = { notes:0, High:0, Medium:0, Low:0 });
      w.notes++; w[prio] = (w[prio] || 0) + 1;
    }
    if (found.length) {
      kwAny++;
      if (isHigh) kwAndHigh++;
      else {
        kwNotHigh++;
        // The keyword rule would raise this to High. Read it and decide.
        if (wouldPromote.length < 25) {
          wouldPromote.push({ id:data[i][0], aiSaid:prio, word:found[0], text:around(note, found[0]) });
        }
      }
    } else if (isHigh) {
      highNoKw++;
      if (wouldMiss.length < 12) {
        wouldMiss.push({ id:data[i][0], text:note.substring(0, 110) + (note.length > 110 ? '...' : '') });
      }
    }
  }

  var res = {
    taggedNotes: tagged,
    aiSaysHigh: aiHigh,
    keywordWouldFire: kwAny,
    agreeBothHigh: kwAndHigh,
    keywordFiresButAiSaysMediumOrLow: kwNotHigh,
    aiSaysHighButNoKeyword: highNoKw,
    ofKeywordHitsPercentActuallyHigh: kwAny ? Math.round(100 * kwAndHigh / kwAny) : 0,
    ofHighPercentTheKeywordWouldCatch: aiHigh ? Math.round(100 * kwAndHigh / aiHigh) : 0,
    perWord: perWord,
    readThese_keywordFiredAnywayLowOrMedium: wouldPromote,
    readThese_highWithNoKeywordAtAll: wouldMiss
  };
  Logger.log(JSON.stringify(res, null, 2));
  return res;
}

function TAG_showBlocked() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), sh = ss.getSheetByName(CONDUCTED_SHEET);
  if (!sh) return { success:false, message:'No conducted sheet' };
  var data = sh.getDataRange().getValues(), out = [];
  for (var i = 1; i < data.length; i++) {
    if (!data[i][0]) continue;
    var flag = (data[i][COL_TAG_FLAG-1]||'').toString();
    var cat  = (data[i][COL_TAG_CAT-1]||'').toString();
    if (flag !== 'Blocked' && cat !== 'Blocker') continue;
    var note = (data[i][15]||'').toString();
    out.push({ row:i+1, id:data[i][0], flag:flag, category:cat,
               escalate:(data[i][COL_TAG_ESC-1]||'').toString(),
               noteMentionsBlock:/block|khand/i.test(note) ? 'YES' : 'no',
               note:note.substring(0,120) });
  }
  Logger.log(JSON.stringify(out, null, 2));
  return { count:out.length, rows:out };
}

// Clear the tag columns on Blocked/Blocker rows so the hourly job re-tags them
// with the corrected prompt. Does NOT touch the escalation-sent flag, so this
// cannot trigger a fresh wave of escalation mails on its own.
function TAG_recheckBlocked() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), sh = ss.getSheetByName(CONDUCTED_SHEET);
  if (!sh) return { success:false, message:'No conducted sheet' };
  var data = sh.getDataRange().getValues(), n = 0, ids = [];
  for (var i = 1; i < data.length; i++) {
    if (!data[i][0]) continue;
    var flag = (data[i][COL_TAG_FLAG-1]||'').toString();
    var cat  = (data[i][COL_TAG_CAT-1]||'').toString();
    if (flag !== 'Blocked' && cat !== 'Blocker') continue;
    sh.getRange(i+1, COL_TAG_AT).setValue('');                  // marks it untagged again
    n++; ids.push(data[i][0]);
  }
  try { cDel('reportData'); } catch(e){}
  Logger.log('Cleared ' + n + ' row(s) for re-tagging: ' + ids.join(', '));
  return { success:true, cleared:n, ids:ids,
           note:'Run TAG_run (or wait for the hourly job) to re-tag these with the corrected prompt.' };
}

// Ensure the Conducted sheet has the tag column headers (run once; also safe to re-run).
function ensureTagHeaders() {
  var sh = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(CONDUCTED_SHEET);
  if (!sh) return 'no sheet';
  var hdr = ['Priority','Flag','Next Action','Escalate','Category','Govt MoM Summary','Tagged At','Escalation Sent At'];
  sh.getRange(1, COL_TAG_PRIORITY, 1, hdr.length).setValues([hdr]);
  return 'headers set';
}

function taggingJob() { try { mtgDeletePending_(); } catch (e) {} try { empAddPending_(); } catch (e) {} return tagUntaggedMeetings(12); }   // small batch: sleeps + retries must fit in 6 min
function installTaggingTrigger() {
  ScriptApp.getProjectTriggers().forEach(function(t){ if (t.getHandlerFunction()==='taggingJob') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('taggingJob').timeBased().everyHours(1).create();
  return 'Tagging trigger installed: taggingJob runs hourly and tags newly conducted meetings.';
}

// ---- Run from the editor ----
function TAG_run()         { ensureTagHeaders(); return tagUntaggedMeetings(10); }   // manual test (tags up to 10)
function TAG_installAuto() { ensureTagHeaders(); return installTaggingTrigger(); }   // hourly auto-tagging

