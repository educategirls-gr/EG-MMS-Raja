// ============================================================
//  WEEKLY REMINDER (Monday, about 8am)
//  One email to each officer listing the meetings they have in the coming
//  seven days: when, with whom, where, about what. Nothing else. Defined by
//  Alok on 27 Sep 2026 as "is week me kab koun si meeting hai", in English.
//  The earlier version also carried pending follow-ups, last week's meetings
//  and a team summary for leads; it was never switched on and is gone.
//
//  Officers with no meeting that week get nothing.
//  Rescheduled meetings are included. Postponing moves the plan row to its new
//  date with status Postponed, and the old version, which looked only at
//  Planned and Follow-up, would have left every rescheduled meeting out.
// ============================================================
var NUDGE_STATUSES = { 'Planned':1, 'Follow-up':1, 'Postponed':1 };

function weeklyMeetingsByOfficer_(now) {
  var pd = sheetRows_(MEETINGS_SHEET) || [];
  var until = now + 7 * 86400000, tz = Session.getScriptTimeZone(), by = {};
  for (var j = 1; j < pd.length; j++) {
    if (!pd[j][0]) continue;
    var st = (pd[j][13] || 'Planned').toString().trim();
    if (!NUDGE_STATUSES[st]) continue;
    var email = (pd[j][4] || '').toString().trim().toLowerCase();
    if (!email) continue;
    var time = fmtTimeVal(pd[j][6]);
    var start = parseStart_(fmtDateVal(pd[j][5]), time);
    if (!start) continue;
    var t = start.getTime();
    if (t < now - 3600000 || t > until) continue;
    var o = by[email] || (by[email] = { email:email, name:(pd[j][2] || '').toString().trim(), meetings:[] });
    o.meetings.push({
      t: t,
      when: Utilities.formatDate(start, tz, 'EEE d MMM'),
      time: /\d/.test(time || '') ? time : '',
      official: (pd[j][9] || '').toString().trim(),
      post: (pd[j][10] || '').toString().trim(),
      district: (pd[j][1] || '').toString().trim(),
      block: (pd[j][COL_PLAN_SKBLOCK - 1] || '').toString().trim(),
      purpose: (pd[j][11] || '').toString().trim(),
      colleague: (pd[j][17] || '').toString().trim(),
      moved: st === 'Postponed'
    });
  }
  Object.keys(by).forEach(function(k){ by[k].meetings.sort(function(a, b){ return a.t - b.t; }); });
  return by;
}

function buildWeeklyReminder_(o, range) {
  var first = ((o.name || '').split(' ')[0]) || 'there';
  var n = o.meetings.length;
  var rows = o.meetings.map(function(m){
    return '<tr style="border-top:1px solid #f0ebe5;">' +
      '<td style="padding:10px 12px;white-space:nowrap;vertical-align:top;"><b>' + _emailEsc(m.when) + '</b>' +
        (m.time ? '<br><span style="color:#6b7280;">' + _emailEsc(m.time) + '</span>' : '') + '</td>' +
      '<td style="padding:10px 12px;vertical-align:top;"><b>' + _emailEsc(m.official || m.post || 'Official') + '</b>' +
        (m.official && m.post ? ', ' + _emailEsc(m.post) : '') +
        '<br><span style="color:#6b7280;">' + _emailEsc(m.district || 'State level') + (m.block ? ' / ' + _emailEsc(m.block) : '') +
        (m.purpose ? ' &middot; ' + _emailEsc(m.purpose) : '') + '</span>' +
        (m.colleague ? '<br><span style="color:#6b7280;">With ' + _emailEsc(m.colleague) + '</span>' : '') +
        (m.moved ? '<br><span style="color:#92400E;font-size:12px;font-weight:600;">Rescheduled</span>' : '') +
      '</td></tr>';
  }).join('');
  return '<div style="margin:0;padding:20px 12px;background:#f4f2ef;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">' +
    '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #e5e7eb;border-radius:12px;">' +
    '<tr><td style="padding:22px 28px 12px;border-bottom:2px solid #7B1010;">' +
      '<div style="font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#7B1010;">Your meetings this week</div>' +
      '<h1 style="font-family:Georgia,serif;font-size:20px;margin:8px 0 3px;">' + n + ' meeting' + (n === 1 ? '' : 's') + ', ' + _emailEsc(range) + '</h1></td></tr>' +
    '<tr><td style="padding:14px 28px 4px;font-size:14px;color:#374151;">Good morning ' + _emailEsc(first) +
      '. Here is what you have planned for the week ahead.</td></tr>' +
    '<tr><td style="padding:8px 28px 0;"><table width="100%" cellpadding="0" cellspacing="0" ' +
      'style="border:1px solid #e5e7eb;border-collapse:collapse;font-size:13px;">' + rows + '</table></td></tr>' +
    '<tr><td style="padding:16px 28px 0;font-size:13px;color:#6b7280;">If a meeting has moved or will not happen, ' +
      'update it in Manage Meetings so the record stays right.</td></tr>' +
    '<tr><td style="padding:16px 28px 24px;"><div style="border-top:1px solid #e5e7eb;padding-top:12px;font-size:11px;color:#9ca3af;">' +
      APP_SHORT + ' &middot; https://' + SITE_HOST + '</div></td></tr>' +
    '</table></div>';
}

// mode 'preview': sends nothing, logs who would get one.
// mode 'test':    up to three sample emails, all to REPORT_TEST_EMAIL.
// mode 'live':    every officer with a meeting in the next seven days.
function sendWeeklyNudges(mode) {
  mode = mode || 'test';
  var now = Date.now(), tz = Session.getScriptTimeZone();
  var range = Utilities.formatDate(new Date(now), tz, 'd MMM') + ' to ' +
              Utilities.formatDate(new Date(now + 6 * 86400000), tz, 'd MMM');
  var by = weeklyMeetingsByOfficer_(now), out = [], done = 0, officers = 0, total = 0;
  Object.keys(by).sort().forEach(function(em){
    var o = by[em];
    if (!o.meetings.length) return;
    officers++; total += o.meetings.length;
    if (mode === 'preview') { out.push(o.name + ' <' + o.email + '>: ' + o.meetings.length); return; }
    if (mode === 'test' && done >= 3) return;
    var to = (mode === 'live') ? o.email : REPORT_TEST_EMAIL;
    try {
      MailApp.sendEmail({
        to: to, name: APP_SHORT + ' ' + STATE_NAME, htmlBody: buildWeeklyReminder_(o, range),
        subject: (mode !== 'live' ? '[TEST -> ' + o.email + '] ' : '') +
                 'Your meetings this week: ' + o.meetings.length + ' (' + range + ')'
      });
      out.push(to + ' (' + o.meetings.length + ')'); done++;
    } catch (e) { out.push('FAIL ' + o.email + ': ' + e.message); }
  });
  Logger.log(officers + ' officer(s) have ' + total + ' meeting(s) between ' + range + '. ' +
             (mode === 'preview' ? 'Nothing sent.' : done + ' email(s) sent (' + mode + ').'));
  Logger.log(out.join('\n'));
  return { success:true, mode:mode, officers:officers, meetings:total, sent:done, details:out };
}
function nudgeJob() { return sendWeeklyNudges('live'); }
function installNudgeTrigger() {
  ScriptApp.getProjectTriggers().forEach(function(t){ if (t.getHandlerFunction()==='nudgeJob') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('nudgeJob').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).create();
  return 'Weekly reminder switched on: nudgeJob runs every Monday around 8am.';
}
// ---- Run from the editor ----
function NUDGE_preview()     { return sendWeeklyNudges('preview'); } // who would get one, sends nothing
function NUDGE_test()        { return sendWeeklyNudges('test'); }    // up to 3 samples, all to REPORT_TEST_EMAIL
function NUDGE_live()        { return sendWeeklyNudges('live'); }    // every officer with a meeting, right now
function NUDGE_installAuto() { return installNudgeTrigger(); }       // every Monday around 8am
function NUDGE_stopAuto() {
  var n = 0;
  ScriptApp.getProjectTriggers().forEach(function(t){ if (t.getHandlerFunction()==='nudgeJob') { ScriptApp.deleteTrigger(t); n++; } });
  return 'Weekly reminder switched off: removed ' + n + ' trigger(s).';
}

// ============================================================
//  MONTHLY REPORT EMAIL DELIVERY
//  Recipients = State / Zone / District leads (each their own scope).
//  Sent from gr@educategirls.ngo via MailApp. Run installMonthlyTrigger()
//  once to schedule for the 1st of each month.
// ============================================================
var REPORT_TEST_EMAIL = 'gr@educategirls.ngo';   // used by mode 'test'

function getReportRecipients() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sh = ss.getSheetByName(EMPLOYEE_SHEET);
  var data = sh.getDataRange().getValues(), out = [];
  for (var i = 1; i < data.length; i++) {
    var email = (data[i][4] || '').toString().trim();
    if (!email) continue;
    var role = normalizeRole_(data[i][5]);
    if (role !== 'State' && role !== 'Zone' && role !== 'District') continue;
    var district = (data[i][0] || '').toString().trim();
    var districts = [district];
    (data[i][7] || '').toString().split(/[,;]/).forEach(function(x){
      var d = x.trim();
      if (d && districts.map(function(z){ return z.toLowerCase(); }).indexOf(d.toLowerCase()) === -1) districts.push(d);
    });
    out.push({ name:(data[i][2]||'').toString().trim(), email:email, role:role,
               zone:(data[i][6]||'').toString().trim(), district:district, districts:districts });
  }
  return out;
}

// Preview who would receive the monthly email (names/roles/emails). Admin only.
function previewReportRecipients() {
  var r = getReportRecipients();
  return { success:true, count:r.length,
    recipients: r.map(function(x){ return { name:x.name, email:x.email, role:x.role, scope:(x.role==='State'?STATE_NAME:x.role==='Zone'?x.zone:x.districts.join(', ')) }; }) };
}

function _emailEsc(s){ return (s==null?'':String(s)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function _pctColor(p){ return p>=80?'#166534':p>=50?'#166534':p>=30?'#9a5b0e':'#991b1b'; }

function buildReportEmailHtml(rep, recipientName) {
  var k = rep.kpis, sc = rep.scope, b = rep.breakdown;
  var byLabel = { zone:'Zone', district:'District', block:'Block' }[b.by] || 'Area';
  var SERIF = "font-family:'Spectral',Georgia,'Times New Roman',serif;";
  function sech(title, tag, cls){
    var ts = (cls==='ai') ? 'color:#7B1010;background:#f6e9e9;' : 'color:#6b7280;background:#f7f2ee;border:1px solid #e5e7eb;';
    return '<table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;"><tr>'+
      '<td style="'+SERIF+'font-size:17px;font-weight:700;color:#1f2937;">'+title+'</td>'+
      '<td align="right"><span style="font-size:10px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;padding:3px 9px;border-radius:20px;'+ts+'">'+tag+'</span></td>'+
      '</tr></table>';
  }
  function pill(planned, p){
    var c,bg,t;
    if(!planned){c='#991b1b';bg='#fbe9e9';t='No activity';}
    else if(p>=80){c='#166534';bg='#e6f0e8';t='On track';}
    else if(p>=50){c='#166534';bg='#e6f0e8';t='Steady';}
    else if(p>=30){c='#9a5b0e';bg='#faf0de';t='Watch';}
    else {c='#991b1b';bg='#fbe9e9';t='Attention';}
    return '<span style="font-size:11px;font-weight:700;padding:2px 9px;border-radius:20px;color:'+c+';background:'+bg+';white-space:nowrap;">'+t+'</span>';
  }
  function tile(lbl, val, color, sub){
    return '<td width="33%" style="background:#fafafa;border:1px solid #e5e7eb;border-radius:10px;padding:12px 14px;">'+
      '<div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#6b7280;letter-spacing:.5px;">'+lbl+'</div>'+
      '<div style="'+SERIF+'font-size:23px;font-weight:700;color:'+(color||'#1f2937')+';margin-top:5px;">'+val+'</div>'+
      (sub?'<div style="font-size:11px;color:#6b7280;margin-top:2px;">'+sub+'</div>':'')+'</td>';
  }
  // One section, one piece. In the PDF the page used to break wherever it
  // happened to fall, so "Meeting Outcomes" sat alone at the foot of page 2
  // with its numbers on page 3, and the section read as missing (Sep 2026
  // report). The same had split the District Leaderboard from its rows.
  // page-break-inside is only read by the PDF converter; mail clients ignore
  // it, so the email body is unchanged. A section too tall for one page is
  // still broken by the converter rather than clipped.
  var KEEP = 'page-break-inside:avoid;break-inside:avoid;';
  function sec(inner){
    return '<tr style="' + KEEP + '"><td style="padding:24px 30px 0;' + KEEP + '">' +
           '<div style="' + KEEP + '">' + inner + '</div></td></tr>';
  }

  // Performance table
  var zsum = 0; (b.rows||[]).forEach(function(r){ zsum += (r.districts||0); });
  var rows = (b.rows||[]).slice(0,15).map(function(r){
    return '<tr style="border-top:1px solid #f0ebe5;"><td style="padding:10px 12px;font-weight:700;">'+_emailEsc(r.name)+'</td>'+
      (b.by==='zone'?'<td align="right" style="padding:10px 12px;">'+(r.districts||0)+'</td>':'')+
      '<td align="right" style="padding:10px 12px;">'+r.planned+'</td><td align="right" style="padding:10px 12px;">'+r.conducted+'</td>'+
      '<td align="right" style="padding:10px 12px;color:'+_pctColor(r.pct)+';font-weight:700;">'+(r.planned?r.pct+'%':'-')+'</td>'+
      '<td style="padding:10px 12px;">'+pill(r.planned,r.pct)+'</td></tr>';
  }).join('');
  var zoneTotal = (b.by==='zone') ? '<tr style="border-top:1px solid #e5e7eb;background:#f7f2ee;font-weight:700;font-size:13px;"><td style="padding:10px 12px;">State total</td><td align="right" style="padding:10px 12px;">'+zsum+'</td><td align="right" style="padding:10px 12px;">'+k.total+'</td><td align="right" style="padding:10px 12px;">'+k.conducted+'</td><td align="right" style="padding:10px 12px;">'+k.success+'%</td><td></td></tr>' : '';
  var perfTable = sec(sech('Performance by '+byLabel,'Computed','calc')+
    '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;border-radius:8px;">'+
    '<tr style="background:#f7f2ee;color:#6b7280;font-size:11px;text-transform:uppercase;"><th align="left" style="padding:10px 12px;">'+byLabel+'</th>'+(b.by==='zone'?'<th align="right" style="padding:10px 12px;">Dist</th>':'')+'<th align="right" style="padding:10px 12px;">Planned</th><th align="right" style="padding:10px 12px;">Conducted</th><th align="right" style="padding:10px 12px;">Success</th><th align="left" style="padding:10px 12px;">Status</th></tr>'+
    rows + zoneTotal + '</table>');

  // Leaderboard (state)
  var lb = '';
  if (b.leaderboard && b.leaderboard.length) {
    var lrows = b.leaderboard.map(function(x,i){
      return '<tr style="border-top:1px solid #f0ebe5;"><td style="padding:10px 12px;color:#a8a29e;font-weight:700;">'+(i+1)+'</td><td style="padding:10px 12px;font-weight:700;">'+_emailEsc(x.name)+'</td><td style="padding:10px 12px;color:#6b7280;">'+_emailEsc(x.zone||'')+'</td><td align="right" style="padding:10px 12px;color:#6b7280;">'+x.planned+'</td><td align="right" style="padding:10px 12px;">'+x.conducted+'</td><td align="right" style="padding:10px 12px;color:'+_pctColor(x.pct)+';font-weight:700;">'+x.pct+'%</td></tr>';
    }).join('');
    lb = sec(sech('District Leaderboard',b.leaderboard.length+' active','calc')+
      '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;border-radius:8px;">'+
      '<tr style="background:#f7f2ee;color:#6b7280;font-size:11px;text-transform:uppercase;"><th align="left" style="padding:10px 12px;">#</th><th align="left" style="padding:10px 12px;">District</th><th align="left" style="padding:10px 12px;">Zone</th><th align="right" style="padding:10px 12px;">Planned</th><th align="right" style="padding:10px 12px;">Conducted</th><th align="right" style="padding:10px 12px;">Success</th></tr>'+
      lrows + '</table>');
  }

  // Participation
  var part = sec(sech('Team Participation','Computed','calc')+
    '<div style="background:#f7f2ee;border:1px solid #e5e7eb;border-radius:10px;padding:16px 18px;">'+
    '<table width="100%" cellpadding="0" cellspacing="0"><tr>'+
    '<td width="92" valign="top"><div style="'+SERIF+'font-size:30px;font-weight:700;color:#166534;">'+k.participation+'%</div><div style="font-size:11px;color:#6b7280;">participation</div></td>'+
    '<td valign="middle" style="padding-left:14px;"><div style="height:9px;background:#e5e7eb;border-radius:6px;"><div style="height:9px;width:'+Math.max(2,Math.min(100,k.participation))+'%;background:#166534;border-radius:6px;font-size:1px;">&nbsp;</div></div>'+
    '<div style="font-size:12px;color:#6b7280;margin-top:8px;"><b style="color:#166534;">'+k.activeStaff+'</b> active &nbsp;&middot;&nbsp; <b style="color:#991b1b;">'+(k.totalStaff-k.activeStaff)+'</b> inactive of '+k.totalStaff+' staff</div></td></tr></table></div>');

  // Meeting focus
  function focusCol(title, arr, wide){
    var body = (arr||[]).map(function(x){ return '<tr><td style="padding:5px 0;font-weight:600;">'+_emailEsc(x.name)+'</td><td align="right" style="padding:5px 0;font-weight:700;">'+x.count+'</td></tr>'; }).join('') || '<tr><td style="color:#a8a29e;padding:5px 0;">No data</td></tr>';
    return '<td '+(wide ? 'colspan="2"' : 'width="50%"')+' valign="top" style="padding:0 8px;"><div style="border:1px solid #e5e7eb;border-radius:10px;padding:10px 14px;"><div style="font-size:12px;font-weight:700;color:#1f2937;margin-bottom:4px;">'+title+'</div><table width="100%" style="font-size:13px;">'+body+'</table></div></td>';
  }
  var focus = (rep.byPurpose&&rep.byPurpose.length || rep.byStakeholder&&rep.byStakeholder.length) ?
    sec(sech('Meeting Focus','Computed','calc')+'<table width="100%" cellpadding="0" cellspacing="0"><tr>'+focusCol('By Purpose',rep.byPurpose)+focusCol('By Stakeholder',rep.byStakeholder)+'</tr>'+
      (rep.byDepartment && rep.byDepartment.length ? '<tr><td colspan="2" style="height:12px;font-size:1px;">&nbsp;</td></tr><tr>'+focusCol('By Department',rep.byDepartment,true)+'</tr>' : '')+'</table>') : '';

  // Outcomes: what came out of the meetings, not just how many happened.
  var oc = rep.outcomes;
  var ocSec = '';
  if (oc && oc.answered) {
    var ocRows = (oc.counts || []).map(function(x){
      return '<tr style="border-top:1px solid #f0ebe5;"><td style="padding:8px 12px;font-weight:600;">'+_emailEsc(x.name)+'</td>'+
        '<td align="right" style="padding:8px 12px;font-weight:700;">'+x.count+'</td></tr>';
    }).join('');
    ocSec = sec(sech('Meeting Outcomes','Reported','calc')+
      '<table width="100%" cellpadding="0" cellspacing="0"><tr>'+
        '<td width="50%" style="padding:0 5px;"><div style="background:#fafafa;border:1px solid #e5e7eb;border-radius:8px;padding:12px 10px;text-align:center;">'+
          '<div style="font-family:Georgia,serif;font-size:24px;font-weight:700;color:#166534;">'+oc.rate+'%</div>'+
          '<div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#6b7280;margin-top:2px;">Produced something</div></div></td>'+
        '<td width="50%" style="padding:0 5px;"><div style="background:#fafafa;border:1px solid #e5e7eb;border-radius:8px;padding:12px 10px;text-align:center;">'+
          '<div style="font-family:Georgia,serif;font-size:24px;font-weight:700;color:#1f2937;">'+oc.concrete+' / '+oc.answered+'</div>'+
          '<div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#6b7280;margin-top:2px;">Meetings</div></div></td>'+
      '</tr></table>'+
      '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;border-radius:8px;margin-top:12px;">'+
      '<tr style="background:#f7f2ee;color:#6b7280;font-size:11px;text-transform:uppercase;"><th align="left" style="padding:10px 12px;">Outcome</th><th align="right" style="padding:10px 12px;">Meetings</th></tr>'+
      ocRows+'</table>'+
      '<div style="font-size:11px;color:#9ca3af;margin-top:8px;">Reported by the officer on the conduct form. A courtesy visit is a normal part of the work, not a poor result.</div>');
  }

  // Relationship health: repeat contact is the actual work, so this reads the
  // whole history of each official rather than this month's meeting count.
  var rel = rep.relationships;
  var relSec = '';
  if (rel && rel.totalOffices) {
    function relTile(label, val, colour) {
      return '<td width="25%" style="padding:0 5px;"><div style="background:#fafafa;border:1px solid #e5e7eb;border-radius:8px;padding:12px 10px;text-align:center;">'+
        '<div style="font-family:Georgia,serif;font-size:24px;font-weight:700;color:'+colour+';">'+val+'</div>'+
        '<div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#6b7280;margin-top:2px;">'+label+'</div></div></td>';
    }
    var coldRows = (rel.cold||[]).map(function(r){
      return '<tr style="border-top:1px solid #f0ebe5;">'+
        '<td style="padding:8px 12px;"><b>'+_emailEsc(r.post)+'</b>'+(r.department?'<br><span style="color:#1d4ed8;font-size:12px;">'+_emailEsc(r.department)+'</span>':'')+(r.lastPerson?'<br><span style="color:#6b7280;font-size:12px;">last met: '+_emailEsc(r.lastPerson)+'</span>':'')+'</td>'+
        '<td style="padding:8px 12px;color:#6b7280;font-size:12px;">'+_emailEsc(r.district)+'</td>'+
        '<td align="right" style="padding:8px 12px;color:#6b7280;font-size:12px;">'+r.count+'</td>'+
        '<td align="right" style="padding:8px 12px;color:#991b1b;font-weight:700;font-size:12px;white-space:nowrap;">'+r.daysSince+' days</td></tr>';
    }).join('');
    var coldTable = coldRows ?
      '<div style="font-size:12px;font-weight:700;color:#991b1b;margin:14px 0 6px;">No contact in '+rel.coldDays+'+ days ('+rel.coldCount+')</div>'+
      '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;border-radius:8px;">'+
      '<tr style="background:#f7f2ee;color:#6b7280;font-size:11px;text-transform:uppercase;"><th align="left" style="padding:10px 12px;">Office</th><th align="left" style="padding:10px 12px;">District</th><th align="right" style="padding:10px 12px;">Meetings</th><th align="right" style="padding:10px 12px;">Last contact</th></tr>'+
      coldRows+'</table>'+
      (rel.coldCount > (rel.cold||[]).length ? '<div style="font-size:11px;color:#9ca3af;margin-top:6px;">Showing the '+(rel.cold||[]).length+' longest gaps of '+rel.coldCount+'.</div>' : '') : '';
    relSec = sec(sech('Relationship Health','Computed','calc')+
      '<table width="100%" cellpadding="0" cellspacing="0"><tr>'+
        relTile('Offices engaged', rel.totalOffices, '#1f2937')+
        relTile('Met this month',    rel.metThisMonth,   '#166534')+
        relTile('First time',        rel.newThisMonth,   '#1D4ED8')+
        relTile('Gone quiet',        rel.coldCount,      '#991b1b')+
      '</tr></table>'+
      '<div style="font-size:12px;color:#6b7280;margin-top:10px;">'+rel.onlyOnce+' of '+rel.totalOffices+' offices have been met only once. Tracked by office, since officials get transferred.</div>'+
      coldTable);
  }

  // Dot lists
  function dotList(items, dotColorFn){
    var body = items.map(function(it){
      return '<tr><td width="16" valign="top" style="padding:9px 0;"><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:'+dotColorFn(it)+';">&nbsp;</span></td>'+
        '<td style="padding:9px 0;"><b>'+_emailEsc(it.h)+'</b>'+(it.d?'<br><span style="color:#6b7280;font-size:13px;">'+_emailEsc(it.d)+'</span>':'')+'</td></tr>';
    }).join('');
    return '<table width="100%" cellpadding="0" cellspacing="0" style="font-size:13.5px;">'+body+'</table>';
  }
  var attItems = (rep.attention||[]).slice(0,4).map(function(a){ return { h:a.title, d:a.detail, level:a.level }; });
  var attention = attItems.length ? sec(sech('Attention Needed','Rules','calc')+dotList(attItems, function(it){ return it.level==='crit'?'#991b1b':it.level==='good'?'#166534':'#9a5b0e'; })) : '';
  var hiItems = (rep.narrative&&rep.narrative.highlights)||[];
  var highlights = hiItems.length ? sec(sech('Highlights','AI-written','ai')+dotList(hiItems, function(){ return '#7B1010'; })) : '';

  // Recommendations (numbered)
  var recItems = (rep.narrative&&rep.narrative.recommendations)||[];
  var recBody = recItems.map(function(x,i){
    return '<tr><td width="34" valign="top" style="padding:9px 0;"><span style="display:inline-block;width:24px;height:24px;line-height:24px;text-align:center;border-radius:7px;background:#f6e9e9;color:#7B1010;font-weight:700;font-size:13px;">'+(i+1)+'</span></td>'+
      '<td style="padding:9px 0 9px 6px;"><b>'+_emailEsc(x.h)+'</b>'+(x.d?' <span style="color:#6b7280;font-size:13px;">'+_emailEsc(x.d)+'</span>':'')+'</td></tr>';
  }).join('');
  var recommendations = recItems.length ? sec(sech('Recommendations','AI-written','ai')+'<table width="100%" cellpadding="0" cellspacing="0" style="font-size:13.5px;">'+recBody+'</table>') : '';

  return '<div style="margin:0;padding:24px 12px;background:#f4f2ef;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">'+
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;">'+
    '<tr><td style="padding:28px 30px 16px;border-bottom:2px solid #7B1010;">'+
      '<div style="font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#7B1010;">Educate Girls &middot; Government Relations &middot; '+_emailEsc(STATE_NAME)+'</div>'+
      '<h1 style="'+SERIF+'font-size:25px;line-height:1.12;margin:9px 0 5px;color:#1f2937;">Monthly GR Meetings Report</h1>'+
      '<div style="font-size:14px;color:#6b7280;"><b style="color:#1f2937;">'+_emailEsc(sc.label)+'</b> &middot; '+_emailEsc(sc.month)+'</div></td></tr>'+
    '<tr><td style="padding:18px 30px 0;font-size:13px;color:#6b7280;">Dear '+_emailEsc(recipientName||'Colleague')+', here is your '+_emailEsc(sc.kind)+'-level summary for '+_emailEsc(sc.month)+'.</td></tr>'+
    sec(sech('Executive Summary','AI-written','ai')+'<div style="background:#f7f2ee;border:1px solid #e5e7eb;border-left:3px solid #7B1010;border-radius:10px;padding:16px 20px;font-size:14.5px;line-height:1.6;">'+_emailEsc(rep.narrative.summary)+'</div>')+
    sec(sech('At a Glance','Computed','calc')+
      '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:8px;">'+
      '<tr>'+tile('Total',k.total,'','Planned in month')+tile('Conducted',k.conducted,'#166534','This month')+tile('Success',k.success+'%','#7B1010','Conducted vs planned')+'</tr>'+
      '<tr>'+tile('Active Staff',k.activeStaff+' / '+k.totalStaff,'',k.participation+'% participation')+tile('Pending',k.pending,'#9a5b0e','Open in month')+tile('Govt MoM',k.govtMom+' / '+k.conducted,'','Official minutes')+'</tr></table>')+
    perfTable + lb + part + focus + ocSec + relSec + attention + highlights + recommendations +
    '<tr><td style="padding:24px 30px 26px;"><div style="border-top:1px solid #e5e7eb;padding-top:14px;font-size:11px;color:#9ca3af;line-height:1.6;">Numbers computed from records; summary and recommendations written by AI. Full analytics portal: https://' + SITE_HOST + '/report.html<br>' + APP_SHORT + ' &middot; automated monthly report.</div></td></tr>'+
    '</table></div>';
}

// mode: 'test' sends every report to REPORT_TEST_EMAIL; 'live' sends to each lead.
function sendMonthlyReports(mode, monthOverride, roleFilter) {
  mode = mode || 'test';
  var recips = getReportRecipients();
  if (roleFilter) recips = recips.filter(function(r){ return r.role === roleFilter; });
  var month = monthOverride || prevMonthKey_();   // default: the just-completed month (Aug on 1 Sep)
  var sent = [], failed = [];
  recips.forEach(function(r){
    try {
      var rep = getMonthlyReport({ role:r.role, zone:r.zone, district:r.district, districts:r.districts, email:r.email, name:r.name }, month);
      if (!rep || !rep.success) { failed.push(r.email + ' (no report)'); return; }
      var html = buildReportEmailHtml(rep, r.name);
      var to = (mode === 'live') ? r.email : REPORT_TEST_EMAIL;
      var attach = [];
      try {
        attach.push(Utilities.newBlob('<html><head><meta charset="utf-8"></head><body>' + html + '</body></html>', 'text/html', 'report.html')
          .getAs('application/pdf')
          .setName('GR-Report-' + rep.scope.label.replace(/[^A-Za-z0-9]+/g,'-') + '-' + rep.scope.month.replace(/\s/g,'') + '.pdf'));
      } catch(pe) { /* PDF optional - send without it if conversion fails */ }
      MailApp.sendEmail({ to:to, subject:'Monthly GR Report - ' + rep.scope.label + ' - ' + rep.scope.month, htmlBody:html, name:APP_SHORT + ' ' + STATE_NAME + ' Reports', attachments:attach });
      sent.push(to + ' [' + r.role + ': ' + (r.role==='State'?'RJ':r.role==='Zone'?r.zone:r.district) + ']');
    } catch(e){ failed.push(r.email + ' ' + e.message); }
  });
  Logger.log('MODE=' + mode + ' | sent=' + sent.length + ' failed=' + failed.length);
  Logger.log(sent.join('\n'));
  if (failed.length) Logger.log('FAILED:\n' + failed.join('\n'));
  return { success:true, mode:mode, sentCount:sent.length, failedCount:failed.length, sent:sent, failed:failed };
}

function monthlyReportJob() { return sendMonthlyReports('live'); }   // uses prevMonthKey_() = just-completed month

// ---- Run these from the editor, in order ----
function REPORT_step1_TEST()        { return sendMonthlyReports('test'); }   // all reports to admin only (review)
function REPORT_step2_SEND_LIVE()   { return sendMonthlyReports('live'); }   // real send to all 33 leads
function REPORT_step3_INSTALL_AUTO(){ return installMonthlyTrigger(); }      // schedule for the 1st of each month

// ---- Re-send only to STATE-level people (e.g. after adding a new state name) ----
function REPORT_STATE_preview() {   // see the State recipients (confirm the new name is here)
  var r = getReportRecipients().filter(function(x){ return x.role === 'State'; });
  return { count:r.length, recipients:r.map(function(x){ return { name:x.name, email:x.email }; }) };
}
function REPORT_STATE_test()   { return sendMonthlyReports('test', null, 'State'); }   // State reports to admin only (review)
// Forget the AI-written summary, highlights and recommendations for a month so
// the next run writes them afresh. Only the words are cached, and only for six
// hours; every number in the report is computed each time. Useful right after
// changing what the model is told, when the old wording would otherwise be
// repeated. Pass nothing for the just-completed month.
function REPORT_clearNarrative(month) {
  month = month || prevMonthKey_();
  var suffix = '_' + month.replace(/\s/g, ''), seen = {}, keys = [];
  function add(kind, label) {
    var k = 'aiNarr_' + kind + '_' + normDist_(label || '').slice(0, 40) + suffix;
    if (!seen[k]) { seen[k] = 1; keys.push(k); }
  }
  add('state', STATE_NAME);
  getReportRecipients().forEach(function(r) {
    if (r.role === 'State') add('state', STATE_NAME);
    else if (r.role === 'Zone') add('zone', r.zone);
    else add('district', (r.districts || []).filter(String).join(', '));
  });
  cDel.apply(null, keys);
  Logger.log('Cleared the AI wording for ' + month + ': ' + keys.length + ' report(s). The next run writes it again.');
  return keys.length;
}
function REPORT_STATE_live()   { return sendMonthlyReports('live', null, 'State'); }   // real send to State people only

// The month so far, to REPORT_TEST_EMAIL only, so a report can be seen before
// the 1st (the other test runs take the just-completed month). The AI wording
// written for this month is cleared afterwards, so a test late in the month
// can never stand in for the real report's summary.
function thisMonthKey_() { var d = new Date(); return _RPT_MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
function REPORT_TEST_thisMonth() {      // the State report for this month, to the test address
  var res = sendMonthlyReports('test', thisMonthKey_(), 'State');
  REPORT_clearNarrative(thisMonthKey_());
  return res;
}
function REPORT_TEST_thisMonthAll() {   // every lead's report for this month, all to the test address
  var res = sendMonthlyReports('test', thisMonthKey_());
  REPORT_clearNarrative(thisMonthKey_());
  return res;
}

function installMonthlyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function(t){ if (t.getHandlerFunction() === 'monthlyReportJob') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('monthlyReportJob').timeBased().onMonthDay(1).atHour(7).create();
  return 'Monthly trigger installed: monthlyReportJob runs on the 1st of every month at ~7am, sending live reports to all leads.';
}

function removeMonthlyTrigger() {
  var n = 0;
  ScriptApp.getProjectTriggers().forEach(function(t){ if (t.getHandlerFunction() === 'monthlyReportJob') { ScriptApp.deleteTrigger(t); n++; } });
  return 'Removed ' + n + ' monthly trigger(s).';
}

