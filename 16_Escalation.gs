// ============================================================
//  TIER 2 - ESCALATION EMAILS (senior CC by hierarchy)
//  When a conducted meeting is Escalate=Yes / High / Blocked, email the
//  officer and CC their senior (Field->District lead, District->Zone lead,
//  Zone->State lead). Sent once per meeting (tracked in col AD).
// ============================================================
var COL_ESC_SENT = 30;   // AD = Escalation Sent At

// Copied on every escalation, whoever filed the meeting, so the state sees
// what is being asked for across all districts. One named person rather than
// everyone holding the State role: there are several, and most of them do not
// need ten of these a month. Blank this out to switch it off.
var ESC_CC_STATE = 'brajeshkumar.sinha@educategirls.ngo';   // Rajasthan State Head (SoH)

// Senior email(s) one level up, from the officer's role + geography.
function findSenior_(emp, recips) {
  var role = (emp && emp.role) || '', me = ((emp && emp.email)||'').toLowerCase(), out = [];
  function push(r){ if (r.email && r.email.toLowerCase() !== me && out.indexOf(r.email) === -1) out.push(r.email); }
  if (role === 'Field') {
    var dists = (emp.districts && emp.districts.length) ? emp.districts : [emp.district];
    // A lead's Additional Districts count too. In Rajasthan a District
    // Operation Lead holds several districts that way, and matching only the
    // lead's home district left officers in the others with no senior at all.
    recips.forEach(function(r){
      var rd = (r.districts && r.districts.length) ? r.districts : [r.district];
      if (r.role==='District' && dists.some(function(d){ return rd.some(function(x){ return normDist_(d)===normDist_(x); }); })) push(r);
    });
    if (!out.length) { var zk=districtToZone_(emp.district); recips.forEach(function(r){ if(r.role==='Zone'&&findZoneKey_(r.zone)===zk) push(r); }); }
  } else if (role === 'District') {
    var zk2 = districtToZone_(emp.district);
    recips.forEach(function(r){ if (r.role==='Zone' && findZoneKey_(r.zone)===zk2) push(r); });
    if (!out.length) recips.forEach(function(r){ if (r.role==='State') push(r); });
  } else if (role === 'Zone') {
    recips.forEach(function(r){ if (r.role==='State') push(r); });
  }
  return out;
}

function buildEscalationEmail_(o) {
  var pc = o.priority==='High' ? '#B91C1C' : '#9a5b0e';
  return '<div style="margin:0;padding:20px 12px;background:#f4f2ef;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">'+
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #e5e7eb;border-radius:12px;">'+
    '<tr><td style="padding:22px 28px 14px;border-bottom:2px solid '+pc+';">'+
      '<div style="font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:'+pc+';">Escalation - Needs attention</div>'+
      '<h1 style="font-family:Georgia,serif;font-size:20px;margin:8px 0 3px;color:#1f2937;">'+_emailEsc(o.category||'Follow-up needed')+'</h1>'+
      '<div style="font-size:13px;color:#6b7280;">'+_emailEsc(o.district)+' &middot; '+_emailEsc(o.conductDate)+'</div></td></tr>'+
    '<tr><td style="padding:16px 28px 0;font-size:14px;line-height:1.6;">'+
      'Dear <b>'+_emailEsc(o.officerName)+'</b>, one of your meetings needs attention.'+
      '<div style="background:#f7f2ee;border:1px solid #e5e7eb;border-radius:8px;padding:12px 16px;margin-top:12px;font-size:13.5px;">'+
        '<b>Meeting:</b> '+_emailEsc(o.stakeholder)+(o.purpose?' &middot; '+_emailEsc(o.purpose):'')+'<br>'+
        '<b>Priority:</b> <span style="color:'+pc+';font-weight:700;">'+_emailEsc(o.priority||'-')+'</span> &nbsp; <b>Status:</b> '+_emailEsc(o.flag||'-')+'<br>'+
        '<b>Next action:</b> '+_emailEsc(o.nextAction||'-')+
      '</div>'+
      (o.keyPoints?'<div style="font-size:12.5px;color:#6b7280;margin-top:10px;"><b style="color:#1f2937;">Note:</b> '+_emailEsc(o.keyPoints.slice(0,300))+'</div>':'')+
    '</td></tr>'+
    '<tr><td style="padding:18px 28px 24px;"><div style="border-top:1px solid #e5e7eb;padding-top:12px;font-size:11px;color:#9ca3af;">Auto-flagged by ' + APP_SHORT + ' from the meeting note. ' + SITE_HOST + '</div></td></tr>'+
    '</table></div>';
}

// ------------------------------------------------------------
//  MEETING PREP BRIEF
//  On demand only (officer taps "Prep"), so nothing here runs on page load
//  and no existing path is touched. Result is cached for 30 min per meeting.
// ------------------------------------------------------------

// Officers type the stakeholder freehand, so compare loosely.
function _prepNorm_(s) {
  return (s||'').toString().toLowerCase()
    .replace(/\b(shri|smt|mr|mrs|ms|dr|sir|madam|maam|ma'am|ji)\b/g, '')
    .replace(/[^a-z0-9ऀ-ॿ]/g, '')
    .trim();
}

function getMeetingPrep(session, meetingId) {
  meetingId = (meetingId||'').toString().trim();
  if (!meetingId) return { success:false, message:'No meeting id' };

  var cacheKey = 'prep_' + meetingId;
  var hit = cGet(cacheKey);
  if (hit) { hit.cached = true; return hit; }

  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var plan = ss.getSheetByName(MEETINGS_SHEET);
  if (!plan) return { success:false, message:'No plan sheet' };

  // 1. Find the planned meeting, and make sure it belongs to this officer.
  var pd = plan.getDataRange().getValues(), me = null;
  for (var i = 1; i < pd.length; i++) {
    if ((pd[i][0]||'').toString().trim() !== meetingId) continue;
    me = { district:(pd[i][1]||'').toString(), officer:(pd[i][2]||'').toString(),
           email:(pd[i][4]||'').toString(), date:fmtDateVal(pd[i][5]),
           time:(pd[i][6]||'').toString(), type:(pd[i][8]||'').toString(),
           name:(pd[i][9]||'').toString(), post:(pd[i][10]||'').toString(),
           purpose:(pd[i][11]||'').toString(), agenda:(pd[i][12]||'').toString() };
    break;
  }
  if (!me) return { success:false, message:'Meeting not found' };
  if (me.email.toLowerCase() !== (session.email||'').toLowerCase()) {
    return { success:false, message:'This meeting belongs to another officer' };
  }

  // 2. Past conducted meetings in the same district, matched by person or by post.
  var con = ss.getSheetByName(CONDUCTED_SHEET);
  var cd = con ? con.getDataRange().getValues() : [];
  var wantName = _prepNorm_(me.name), wantPost = _prepNorm_(me.post), wantDist = normDist_(me.district);
  var byPerson = [], byPost = [], myNotes = [];
  for (var j = 1; j < cd.length; j++) {
    if (!cd[j][0]) continue;
    var note = (cd[j][15]||'').toString().trim();
    // language sample: this officer's own writing, from any meeting
    if (note && (cd[j][4]||'').toString().toLowerCase() === me.email.toLowerCase()) myNotes.push(note);
    if (normDist_((cd[j][1]||'').toString()) !== wantDist) continue;
    var nm = _prepNorm_(cd[j][9]), pt = _prepNorm_(cd[j][10]);
    var rec = { date:fmtDateVal(cd[j][13]), by:(cd[j][2]||'').toString(),
                stakeholder:(cd[j][9]||'').toString(), post:(cd[j][10]||'').toString(),
                purpose:(cd[j][11]||'').toString(), note:note,
                flag:(cd[j][COL_TAG_FLAG-1]||'').toString(),
                nextAction:(cd[j][COL_TAG_NEXT-1]||'').toString(),
                category:(cd[j][COL_TAG_CAT-1]||'').toString() };
    if (wantName && nm === wantName)      byPerson.push(rec);
    else if (wantPost && pt === wantPost) byPost.push(rec);
  }
  byPerson.sort(function(a,b){ return monthSortVal_(b.date) - monthSortVal_(a.date); });
  byPost.sort(function(a,b){ return monthSortVal_(b.date) - monthSortVal_(a.date); });

  var hist = byPerson.concat(byPost).slice(0, 8);    // keep the prompt small
  var res = {
    success: true,
    meeting: { id:meetingId, stakeholder:me.name, post:me.post, district:me.district,
               date:me.date, time:me.time, purpose:me.purpose },
    counts: { withPerson:byPerson.length, withPost:byPost.length },
    history: hist.map(function(h){ return { date:h.date, by:h.by, purpose:h.purpose, flag:h.flag }; }),
    brief: ''
  };

  if (!hist.length) {
    res.brief = '';
    res.firstMeeting = true;
    cPut(cacheKey, res, C_TTL_EMP);
    return res;
  }

  // 3. Ask the model for the brief, written in the officer's own language.
  var sample = myNotes.slice(-4).join(' | ').substring(0, 500);
  var lines = hist.map(function(h){
    return '- ' + h.date + ' (' + h.purpose + '; status: ' + (h.flag||'-') +
           (h.nextAction ? '; next: ' + h.nextAction : '') + '): ' + h.note.substring(0, 300);
  }).join('\n');

  var prompt =
    'You are briefing a government-relations field officer who is about to meet a government official again. '+
    'Write a SHORT prep brief from the past meeting records below.\n'+
    'LANGUAGE (important): write the brief in the SAME language and script the officer himself uses in his own notes. '+
    'If his notes are Roman-script Hinglish, reply in Roman-script Hinglish. If Devanagari Hindi, reply in Devanagari. '+
    'If English, reply in English. Match his style, do not translate him into another language. '+
    'Here is a sample of his own writing: "' + sample + '"\n'+
    'METHOD: read each past record fully and judge from the whole sentence, never from a single keyword. '+
    'Note that "block" (khand) is an administrative area in India, not an obstruction. '+
    'Past tense like "kar diya", "submit ki", "ho gaya" means that thing is ALREADY DONE, so put it under done, not under pending.\n'+
    'Return STRICT JSON only, no markdown: '+
    '{"summary":"1 or 2 lines on the relationship so far","done":["things already achieved, short lines"],'+
    '"pending":["things still open or promised but not delivered, short lines"],'+
    '"talkingPoints":["2 to 4 things to raise in this meeting, short lines"]}. '+
    'Use [] for any list with nothing to report. At most 3 items per list, each under 15 words. Do not invent anything that is not in the records. Do not use em dashes.\n'+
    'UPCOMING MEETING: ' + me.name + ' (' + me.post + '), ' + me.district + ', purpose: ' + me.purpose + '\n'+
    'PAST RECORDS (newest first):\n' + lines + '\n\n'+
    'Reply with the JSON object only. No explanation before or after it.';

  var rawLLM = callLLM(prompt);
  var o = _parseJson_(rawLLM);
  if (o) {
    res.brief = {
      summary: (o.summary||'').toString(),
      done: Array.isArray(o.done) ? o.done : [],
      pending: Array.isArray(o.pending) ? o.pending : [],
      talkingPoints: Array.isArray(o.talkingPoints) ? o.talkingPoints : []
    };
  } else {
    res.brief = '';
    res.aiFailed = true;    // the raw history is still returned, so the popup is never empty
    res.rawLen = (rawLLM||'').length;              // 0 means the API call itself failed
    res.rawSample = (rawLLM||'').substring(0, 400); // what the model actually replied
  }
  // Only cache a brief that actually came out. Caching a failure would keep
  // serving the same empty result for half an hour after the model recovers.
  if (!res.aiFailed) cPut(cacheKey, res, C_TTL_EMP);
  return res;
}

// Run from the editor to see exactly why a prep brief failed: the model's raw
// reply, or length 0 if the API call itself did not come back.
function PREP_debug() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var plan = ss.getSheetByName(MEETINGS_SHEET);
  var pd = plan.getDataRange().getValues(), id = '', email = '';
  for (var i = pd.length - 1; i >= 1; i--) {                    // newest first
    var st = (pd[i][13]||'').toString();
    if (st !== 'Planned' && st !== 'Follow-up') continue;
    if ((pd[i][4]||'').toString().toLowerCase() !== REPORT_TEST_EMAIL.toLowerCase()) continue;
    id = (pd[i][0]||'').toString(); email = (pd[i][4]||'').toString(); break;
  }
  if (!id) return { message:'No planned meeting found for ' + REPORT_TEST_EMAIL };
  cDel('prep_' + id);                                          // force a fresh model call
  var r = getMeetingPrep({ email:email }, id);
  Logger.log(JSON.stringify(r, null, 2));
  return r;
}

// Dry run: who WOULD get an escalation right now, and why every other row is
// skipped. Sends nothing and writes nothing, so it is always safe to run.
function ESC_preview() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), sh = ss.getSheetByName(CONDUCTED_SHEET);
  if (!sh) return { success:false, message:'no sheet' };
  var data = sh.getDataRange().getValues();
  var skip = { notTagged:0, alreadySent:0, resolved:0, nothingToEscalate:0, testProfile:0 };
  var list = [];
  for (var i = 1; i < data.length; i++) {
    if (!data[i][0]) continue;
    if (!(data[i][COL_TAG_AT-1]||'').toString().trim())   { skip.notTagged++;   continue; }
    if ((data[i][COL_ESC_SENT-1]||'').toString().trim())  { skip.alreadySent++; continue; }
    var prio = (data[i][COL_TAG_PRIORITY-1]||'').toString();
    var flag = (data[i][COL_TAG_FLAG-1]||'').toString();
    var escY = (data[i][COL_TAG_ESC-1]||'').toString();
    if (flag === 'Resolved') { skip.resolved++; continue; }
    if (!(prio === 'High' || flag === 'Blocked' || escY === 'Yes')) { skip.nothingToEscalate++; continue; }
    // Same rule as the live run: the developer's test profile never escalates.
    var pe = getEmployeeByEmail((data[i][4]||'').toString().trim().toLowerCase());
    if (pe && /^test/i.test((pe.designation || '').toString().trim())) { skip.testProfile++; continue; }
    list.push({ row:i+1, id:data[i][0], officer:(data[i][2]||'').toString(),
                district:(data[i][1]||'').toString(), priority:prio, flag:flag, escalate:escY,
                nextAction:(data[i][COL_TAG_NEXT-1]||'').toString(),
                note:(data[i][15]||'').toString().substring(0,140) });
  }
  var res = { wouldSendNow:list.length, skipped:skip, rows:list };
  Logger.log(JSON.stringify(res, null, 2));
  return res;
}

// mode 'test' sends all to REPORT_TEST_EMAIL; 'live' emails the officer + CC senior.
function sendEscalations(mode, limit) {
  mode = mode || 'test'; limit = limit || 25;
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID), sh = ss.getSheetByName(CONDUCTED_SHEET);
  if (!sh) return { success:false, message:'no sheet' };
  var data = sh.getDataRange().getValues();
  var recips = getReportRecipients();
  var done = 0, out = [];
  for (var i = 1; i < data.length && done < limit; i++) {
    if (!data[i][0]) continue;
    if (!(data[i][COL_TAG_AT-1]||'').toString().trim()) continue;                 // not tagged
    if ((data[i][COL_ESC_SENT-1]||'').toString().trim()) continue;                // already escalated
    var prio = (data[i][COL_TAG_PRIORITY-1]||'').toString();
    var flag = (data[i][COL_TAG_FLAG-1]||'').toString();
    var escY = (data[i][COL_TAG_ESC-1]||'').toString();
    // Resolved means the work is already done. A finished item never needs a
    // senior's attention, however high its priority was rated.
    if (flag === 'Resolved') continue;
    var esc = prio === 'High' || flag === 'Blocked' || escY === 'Yes';
    if (!esc) continue;
    var email = (data[i][4]||'').toString().trim();
    if (!email) continue;
    var emp = getEmployeeByEmail(email.toLowerCase());
    if (!emp) continue;
    // The developer's own test profile (a designation starting "Test") never
    // escalates for real: its meetings would otherwise reach the State Head, who
    // is copied on every escalation. Test mode still shows them, since those
    // emails go to the admin only (2 Oct 2026).
    if (mode === 'live' && /^test/i.test((emp.designation || '').toString().trim())) continue;
    var seniors = findSenior_(emp, recips);
    // findSenior_ answers who sits above someone, and above a zone lead is the
    // whole state team. That is the right answer to that question and the
    // wrong list to copy: only one of them wants ten of these a month. So any
    // state address it returns is dropped here, and the named one added back
    // below. Doing it this way keeps findSenior_ honest about the hierarchy
    // and puts the mailing policy in one place.
    var stateSet = {};
    recips.forEach(function(r){ if (r.role === 'State' && r.email) stateSet[r.email.toLowerCase()] = 1; });
    seniors = seniors.filter(function(e){ return !stateSet[e.toLowerCase()]; });

    // findSenior_ goes exactly one level up, which means the state lead only
    // ever saw a zone lead's escalations. Almost all of these come from field
    // officers and stopped at the district lead, so the state had no sight of
    // what was being asked for across the state.
    if (ESC_CC_STATE &&
        ESC_CC_STATE.toLowerCase() !== email.toLowerCase() &&      // their own meeting
        seniors.map(function(x){ return x.toLowerCase(); }).indexOf(ESC_CC_STATE.toLowerCase()) === -1) {
      seniors.push(ESC_CC_STATE);
    }
    var html = buildEscalationEmail_({
      officerName:(data[i][2]||'').toString(), district:(data[i][1]||'').toString(),
      stakeholder:(data[i][9]||'').toString(), purpose:(data[i][11]||'').toString(),
      conductDate:fmtDateVal(data[i][13]), meetingType:(data[i][8]||'').toString(),
      priority:(data[i][22]||'').toString(), flag:(data[i][23]||'').toString(),
      category:(data[i][26]||'').toString(), nextAction:(data[i][24]||'').toString(),
      keyPoints:(data[i][15]||'').toString()
    });
    var to = (mode==='live') ? email : REPORT_TEST_EMAIL;
    var cc = (mode==='live') ? seniors.join(',') : '';
    var subj = 'Escalation: '+(data[i][26]||'Follow-up')+' - '+(data[i][1]||'')+' meeting';
    if (mode !== 'live') subj = '[TEST -> officer:'+email+' | CC senior:'+(seniors.join(',')||'NONE FOUND')+'] '+subj;
    var opts = { to:to, subject:subj, htmlBody:html, name:APP_SHORT + ' ' + STATE_NAME + ' Alerts' };
    if (cc) opts.cc = cc;
    try {
      MailApp.sendEmail(opts);
      if (mode === 'live') sh.getRange(i+1, COL_ESC_SENT).setValue(new Date());   // test never marks
      done++; out.push(to + (cc?(' cc '+cc):'') + ' [' + (data[i][26]||'') + ']');
    } catch(e){ out.push('FAIL '+email+' '+e.message); }
  }
  Logger.log('Escalations sent: '+done); Logger.log(out.join('\n'));
  return { success:true, mode:mode, sent:done, details:out };
}

function escalationJob() { try { mtgDeletePending_(); } catch (e) {} try { empAddPending_(); } catch (e) {} return sendEscalations('live', 40); }
function installEscalationTrigger() {
  ScriptApp.getProjectTriggers().forEach(function(t){ if (t.getHandlerFunction()==='escalationJob') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('escalationJob').timeBased().everyHours(1).create();
  return 'Escalation trigger installed: escalationJob runs hourly.';
}
// ---- Run from the editor ----
function ESC_step1_TEST()      { return sendEscalations('test', 25); }   // all to admin (review)
function ESC_step2_LIVE()      { return sendEscalations('live', 40); }   // officer + senior CC
function ESC_installAuto()     { return installEscalationTrigger(); }    // hourly auto
function ESC_stopAuto()        { var n=0; ScriptApp.getProjectTriggers().forEach(function(t){ if(t.getHandlerFunction()==='escalationJob'){ ScriptApp.deleteTrigger(t); n++; } }); return 'Escalation paused: removed '+n+' trigger(s). Re-enable later with ESC_installAuto.'; }
function ESC_reset()           { var sh=SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(CONDUCTED_SHEET); var n=sh.getLastRow(); if(n>1) sh.getRange(2,COL_ESC_SENT,n-1,1).clearContent(); return 'Cleared escalation-sent flags on '+(n-1)+' rows.'; }

