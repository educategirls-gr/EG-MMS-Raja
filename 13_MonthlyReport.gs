// ------------------------------------------------------------
//  EMPLOYEE LOOKUP BY NAME
// ------------------------------------------------------------
function getEmployeeByName(name) {
  var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(EMPLOYEE_SHEET);
  if (!sheet) return null;
  var data = sheet.getDataRange().getValues();
  var nameLower = name.toLowerCase();
  for (var i = 1; i < data.length; i++) {
    var rowName = data[i][2] ? data[i][2].toString().trim().toLowerCase() : '';
    if (rowName === nameLower) {
      return {
        name:        data[i][2] || '',
        designation: data[i][3] || '',
        email:       data[i][4] ? data[i][4].toString().trim() : ''
      };
    }
  }
  return null;
}

// ------------------------------------------------------------
//  DISTRICT REPORT - detailed breakdown for one district
// ------------------------------------------------------------
// ------------------------------------------------------------
//  REPORT DATA (public) - every meeting with district + block +
//  status + date, for the open Analytics Portal. Block is resolved
//  from the creator's email via Employee_DB. Client filters by
//  District × Block × Month (any combination, incl. "All").
// ------------------------------------------------------------
// ------------------------------------------------------------
//  MONTHLY REPORT - role-scoped (State→all, Zone→zone, District/Field→district).
//  All numbers computed here (exact); narrative is a template (Phase 1, no AI).
// ------------------------------------------------------------
var _RPT_MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function monthKeyOf_(m) {
  var s = (m.status === 'Conducted' ? (m.conductDate || m.date) : m.date) || '';
  var p = s.toString().trim().split(' ');
  return p.length >= 3 ? (p[1] + ' ' + p[2]) : '';
}
function monthSortVal_(k) { var p = (k||'').split(' '); return (parseInt(p[1], 10) || 0) * 12 + _RPT_MONTHS.indexOf(p[0]); }
// The just-completed calendar month, e.g. run on 1 Sep -> "Aug 2026".
function prevMonthKey_() { var d = new Date(); d.setDate(1); d.setDate(0); return _RPT_MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }

function getMonthlyReport(session, monthParam) {
  try {
    var role = (session && session.role || '').toString();

    // ── Scope from role ──
    var scopeDistricts = null, scopeKind = 'state', scopeLabel = STATE_NAME;
    if (role === 'Zone') {
      var zk = findZoneKey_(session.zone);
      scopeDistricts = zk ? ZONE_DISTRICTS[zk].slice() : [];
      scopeKind = 'zone'; scopeLabel = (session.zone || 'Zone');
    } else if (role === 'District' || role === 'Field') {
      scopeDistricts = (session.districts && session.districts.length) ? session.districts.slice() : [session.district];
      scopeKind = 'district'; scopeLabel = scopeDistricts.filter(String).join(', ');
    }
    function inScope(d) {
      if (!scopeDistricts) return true;
      for (var i = 0; i < scopeDistricts.length; i++) if (normDist_(scopeDistricts[i]) === normDist_(d)) return true;
      return false;
    }

    // ── Data (cached) ──
    var rd = getReportData();      var allM = (rd && rd.meetings)  ? rd.meetings  : [];
    var em = getEmployeeMaster();  var allE = (em && em.employees) ? em.employees : [];

    // available months (newest last)
    var mset = {};
    allM.forEach(function(m){ var k = monthKeyOf_(m); if (k) mset[k] = 1; });
    var months = Object.keys(mset).sort(function(a,b){ return monthSortVal_(a) - monthSortVal_(b); });
    var month = monthParam || months[months.length - 1] || '';

    // month + scope slice
    var mm = allM.filter(function(m){ return monthKeyOf_(m) === month && inScope(m.district); });
    var conducted = mm.filter(function(m){ return m.status === 'Conducted'; });
    var emps = allE.filter(function(e){ return e.district && inScope(e.district); });

    // active staff = distinct conductors this month
    var activeNames = {};
    conducted.forEach(function(m){ if (m.employeeName) activeNames[m.employeeName.trim().toLowerCase()] = 1; });
    var activeStaff = emps.filter(function(e){ return activeNames[(e.name||'').trim().toLowerCase()]; }).length;

    var pct = function(n, d){ return d ? Math.round(n / d * 100) : 0; };
    var success = pct(conducted.length, mm.length);
    var distsActive = {}, distsScope = {};
    conducted.forEach(function(m){ if (m.district) distsActive[normDist_(m.district)] = 1; });
    emps.forEach(function(e){ if (e.district) distsScope[normDist_(e.district)] = 1; });
    var pending = mm.filter(function(m){ return ['Planned','Follow-up','Postponed'].indexOf(m.status) !== -1; }).length;
    var govtMom = conducted.filter(function(m){ return (m.govtMom || '').toString().trim(); }).length;

    // ── Primary breakdown (state→zone, zone→district, district→block) ──
    function activeIn(list){ var s={}; list.forEach(function(m){ if(m.status==='Conducted' && m.employeeName) s[m.employeeName.trim().toLowerCase()]=1; }); return Object.keys(s).length; }
    function groupBy(keyFn){
      var g = {};
      mm.forEach(function(m){ var k = keyFn(m) || '-'; if (!g[k]) g[k] = { name:k, list:[], planned:0, conducted:0 }; g[k].planned++; g[k].list.push(m); if (m.status==='Conducted') g[k].conducted++; });
      return Object.keys(g).map(function(k){ var r=g[k]; return { name:r.name, planned:r.planned, conducted:r.conducted, pct:pct(r.conducted,r.planned), activeStaff:activeIn(r.list) }; });
    }
    var breakdown = { by:'', rows:[], leaderboard:[] };
    if (scopeKind === 'state' && Object.keys(ZONE_DISTRICTS).length <= 1) {
      // No zones (Rajasthan): the one group would make a one-row "by zone"
      // table, followed by a district leaderboard saying what that row hides.
      // The state is broken down by district instead, as a zone report is.
      breakdown.by = 'district';
      breakdown.rows = groupBy(function(m){ return m.district || '-'; }).sort(function(a,b){ return b.conducted - a.conducted; });
    } else if (scopeKind === 'state') {
      breakdown.by = 'zone';
      var zg = {};
      mm.forEach(function(m){ var z = districtToZone_(m.district) || 'State'; if (!zg[z]) zg[z] = { name:z, planned:0, conducted:0, list:[] }; zg[z].planned++; zg[z].list.push(m); if (m.status==='Conducted') zg[z].conducted++; });
      breakdown.rows = Object.keys(ZONE_DISTRICTS).map(function(z){
        var r = zg[z] || { planned:0, conducted:0, list:[] };
        var dcount = (ZONE_DISTRICTS[z] ? ZONE_DISTRICTS[z].length : 0);
        return { name:z, districts:dcount, planned:r.planned, conducted:r.conducted, pct:pct(r.conducted,r.planned), activeStaff:activeIn(r.list) };
      }).sort(function(a,b){ return b.conducted - a.conducted; });
      // state-level row (zone-less districts like Lucknow), shown only when present
      if (zg['State']) {
        var uz = zg['State'];
        breakdown.rows.push({ name:'State', districts:1, planned:uz.planned, conducted:uz.conducted, pct:pct(uz.conducted,uz.planned), activeStaff:activeIn(uz.list) });
      }
      // district leaderboard: full list of districts with any conducted meeting (zero-conducted go to Attention Needed)
      breakdown.leaderboard = groupBy(function(m){ return m.district || '-'; })
        .map(function(r){ r.zone = districtToZone_(r.name) || 'State'; return r; })
        .filter(function(r){ return r.conducted > 0 && r.name !== '-'; })
        .sort(function(a,b){ return b.conducted - a.conducted; });
    } else if (scopeKind === 'zone') {
      breakdown.by = 'district';
      breakdown.rows = groupBy(function(m){ return m.district || '-'; }).sort(function(a,b){ return b.conducted - a.conducted; });
    } else {
      breakdown.by = 'block';
      breakdown.rows = groupBy(function(m){ return (m.block || '').trim() || 'District-level'; }).sort(function(a,b){ return b.conducted - a.conducted; });
    }

    // zero-activity areas (in scope, original names) - districts (or blocks for district scope)
    var zeroAreas = [];
    if (scopeKind === 'district') {
      var blockSet = {};
      emps.forEach(function(e){ if (e.block) blockSet[e.block] = 1; });
      var activeBlocks = {}; conducted.forEach(function(m){ if (m.block) activeBlocks[normDist_(m.block)] = 1; });
      zeroAreas = Object.keys(blockSet).filter(function(b){ return !activeBlocks[normDist_(b)]; });
    } else {
      var distNames = {};
      emps.forEach(function(e){ if (e.district) distNames[normDist_(e.district)] = e.district; });
      zeroAreas = Object.keys(distNames).filter(function(k){ return !distsActive[k]; }).map(function(k){ return distNames[k]; });
    }

    // focus
    function tally(list, key){ var o={}; list.forEach(function(m){ var k=(m[key]||'-').toString().trim()||'-'; o[k]=(o[k]||0)+1; }); return Object.keys(o).map(function(k){ return { name:k, count:o[k] }; }).sort(function(a,b){ return b.count-a.count; }).slice(0,6); }
    var byPurpose = tally(conducted, 'purpose');
    var byStakeholder = tally(conducted, 'stakeholderPost');
    var byDepartment = tally(conducted.filter(function(m){ return (m.department||'').toString().trim(); }), 'department');

    // ── Outcomes ──
    // Every report so far counts activity: how many meetings happened. This
    // counts what came out of them, which is the actual job. The officer picks
    // the outcome on the conduct form, so this is reported, not inferred.
    var OUTCOME_CONCRETE = { Commitment:1, Information:1, Permission:1 };
    var ocCounts = {}, ocAnswered = 0, ocConcrete = 0;
    conducted.forEach(function(m){
      var o = (m.outcome || '').toString().trim();
      if (!o) return;
      ocAnswered++;
      ocCounts[o] = (ocCounts[o] || 0) + 1;
      if (OUTCOME_CONCRETE[o]) ocConcrete++;
    });
    var outcomes = {
      answered: ocAnswered,                    // older meetings predate the question
      concrete: ocConcrete,
      rate: pct(ocConcrete, ocAnswered),
      counts: Object.keys(ocCounts).map(function(k){ return { name:k, count:ocCounts[k] }; })
                    .sort(function(a,b){ return b.count - a.count; })
    };

    // ── Relationship health ──
    // Government relations is repeat contact, so each official is tracked as an
    // ongoing relationship rather than as a pile of separate meetings. This part
    // reads the whole history, not just the report month, but measures it as of
    // the END of the report month so an old report keeps reading the same way.
    var COLD_DAYS = 60;
    function relMonthEdge_(k, atEnd) {
      var p = (k||'').split(' '), mi = _RPT_MONTHS.indexOf(p[0]), yr = parseInt(p[1], 10);
      if (mi < 0 || isNaN(yr)) return 0;
      return atEnd ? new Date(yr, mi + 1, 0, 23, 59, 59).getTime() : new Date(yr, mi, 1).getTime();
    }
    function relTs_(m) {
      var s = ((m.conductDate || m.date) || '').toString().trim().split(' ');
      if (s.length < 3) return 0;
      var d = parseInt(s[0], 10), mi = _RPT_MONTHS.indexOf(s[1]), y = parseInt(s[2], 10);
      return (isNaN(d) || mi < 0 || isNaN(y)) ? 0 : new Date(y, mi, d).getTime();
    }
    var relRefTs   = relMonthEdge_(month, true)  || Date.now();
    var relStartTs = relMonthEdge_(month, false);
    var relMap = {};
    allM.forEach(function(m){
      if (m.status !== 'Conducted' || !inScope(m.district)) return;
      // Keyed on the POST, not the person. Officers get transferred, but the
      // office carries the relationship: the BSA of a district stays the BSA.
      // Falls back to the person's name only when no post was recorded.
      var post = (m.stakeholderPost||'').toString().trim();
      var person = (m.stakeholderName||'').toString().trim();
      var pk = _prepNorm_(post) || _prepNorm_(person);
      if (!pk) return;
      var ts = relTs_(m);
      if (!ts || ts > relRefTs) return;                 // nothing after this report's month
      // The same post exists in several departments, so the department joins the key.
      var dept = (m.department||'').toString().trim();
      var k = normDist_(m.district) + '|' + _prepNorm_(dept) + '|' + pk;
      var r = relMap[k] || (relMap[k] = { post:(post || person), department:dept, district:(m.district||'').toString().trim(),
                                          lastPerson:'', people:{}, count:0, first:ts, last:0 });
      r.count++;
      if (person) r.people[_prepNorm_(person)] = 1;
      if (ts < r.first) r.first = ts;
      if (ts > r.last) { r.last = ts; if (person) r.lastPerson = person; }
    });
    Object.keys(relMap).forEach(function(k){ var r = relMap[k]; r.peopleCount = Object.keys(r.people).length; delete r.people; });
    var relAll  = Object.keys(relMap).map(function(k){ return relMap[k]; });
    var relCold = relAll.filter(function(r){ return r.last && (relRefTs - r.last) > COLD_DAYS * 86400000; })
                        .sort(function(a,b){ return a.last - b.last; });
    var relSeen = {};
    conducted.forEach(function(m){
      var pk = _prepNorm_(m.stakeholderPost) || _prepNorm_(m.stakeholderName);
      if (pk) relSeen[normDist_(m.district) + '|' + _prepNorm_(m.department) + '|' + pk] = 1;
    });
    var relationships = {
      totalOffices:   relAll.length,
      metThisMonth:   Object.keys(relSeen).length,
      newThisMonth:   relStartTs ? relAll.filter(function(r){ return r.first >= relStartTs; }).length : 0,
      onlyOnce:       relAll.filter(function(r){ return r.count === 1; }).length,
      coldDays:       COLD_DAYS,
      coldCount:      relCold.length,
      cold:           relCold.slice(0, 10).map(function(r){
                        return { post:r.post, department:r.department, district:r.district, lastPerson:r.lastPerson,
                                 peopleCount:r.peopleCount, count:r.count,
                                 daysSince: Math.round((relRefTs - r.last) / 86400000) };
                      })
    };

    // ── Attention (rules) ──
    var attention = [];
    var areaWord = scopeKind === 'district' ? 'blocks' : 'districts';
    if (zeroAreas.length) attention.push({ level:'crit', title:zeroAreas.length + ' ' + areaWord + ' with no activity', detail:zeroAreas.slice(0,8).join(', ') + (zeroAreas.length>8?' +more':'') });
    if (pending) attention.push({ level:'warn', title:pending + ' follow-ups / planned meetings pending', detail:'Open in ' + month });
    if (conducted.length && govtMom < conducted.length) attention.push({ level:'warn', title:'Govt MoM pending on ' + (conducted.length - govtMom) + ' of ' + conducted.length, detail:'Only ' + govtMom + ' conducted meetings have official minutes uploaded' });
    if (relationships.coldCount) attention.push({ level:'warn', title:relationships.coldCount + ' offices with no contact in ' + COLD_DAYS + '+ days', detail:relationships.cold.slice(0,4).map(function(r){ return r.post + ' ' + r.district + ' (' + r.daysSince + 'd)'; }).join(', ') + (relationships.coldCount > 4 ? ' +more' : '') });
    if (scopeKind === 'state' && breakdown.rows.length > 1) {
      var worst = breakdown.rows.slice().sort(function(a,b){ return a.pct - b.pct; })[0];
      if (worst) attention.push({ level:'warn', title:worst.name + ' is the lowest-performing ' + breakdown.by + ' (' + worst.pct + '%)', detail:worst.conducted + ' of ' + worst.planned + ' conducted' });
    }

    // ── Narrative (Phase 1 template - grounded in the numbers) ──
    var best = breakdown.rows[0];
    var topPerf = breakdown.leaderboard[0] || breakdown.rows[0];
    var summary = 'In ' + month + ', ' + scopeLabel + ' conducted ' + conducted.length + ' of ' + mm.length +
      ' planned meetings (' + success + '% success rate)' + (best ? ', led by ' + best.name + ' (' + best.pct + '%)' : '') + '. ' +
      'Staff participation stood at ' + pct(activeStaff, emps.length) + '% (' + activeStaff + ' of ' + emps.length + ' active)' +
      (zeroAreas.length ? ', and ' + zeroAreas.length + ' ' + areaWord + ' recorded no activity' : '') + '.';
    var highlights = [];
    if (topPerf) highlights.push({ h: topPerf.name + ' led with ' + topPerf.conducted + ' conducted (' + topPerf.pct + '%)', d: 'Strongest ' + (scopeKind==='state'?'district':breakdown.by) + ' this month.' });
    if (byPurpose[0]) highlights.push({ h: 'Focus on ' + byPurpose[0].name + ' (' + byPurpose[0].count + ' meetings)', d: 'Most common meeting purpose.' });
    if (byStakeholder[0]) highlights.push({ h: 'Most engaged: ' + byStakeholder[0].name + ' (' + byStakeholder[0].count + ')', d: 'Top government stakeholder met.' });
    var recs = [];
    if (zeroAreas.length) recs.push({ h:'Activate the ' + zeroAreas.length + ' inactive ' + areaWord + ' first.', d:zeroAreas.slice(0,5).join(', ') + ' had no conducted meetings.' });
    if (pending) recs.push({ h:'Close the ' + pending + ' pending follow-ups.', d:'Convert planned/postponed meetings before month-end.' });
    if (conducted.length && govtMom < conducted.length) recs.push({ h:'Push Govt MoM collection.', d:'Only ' + pct(govtMom, conducted.length) + '% of meetings have official minutes.' });
    if (relationships.coldCount) recs.push({ h:'Re-engage the ' + relationships.coldCount + ' offices that have gone quiet.', d:'No contact for over ' + COLD_DAYS + ' days. Longest gap: ' + (relationships.cold[0] ? relationships.cold[0].post + ' ' + relationships.cold[0].district + ', ' + relationships.cold[0].daysSince + ' days' : '') + '.' });
    if (relationships.onlyOnce && relationships.totalOffices) recs.push({ h:'Build depth, not just reach.', d:relationships.onlyOnce + ' of ' + relationships.totalOffices + ' offices have been met only once. Repeat contact is what moves government work.' });

    var resp = {
      success: true,
      scope: { kind:scopeKind, label:scopeLabel, role:role, month:month, generatedAt:new Date().toISOString() },
      months: months,
      kpis: { total:mm.length, conducted:conducted.length, success:success,
              totalStaff:emps.length, activeStaff:activeStaff, participation:pct(activeStaff, emps.length),
              distsActive:Object.keys(distsActive).length, distsInScope:Object.keys(distsScope).length,
              pending:pending, govtMom:govtMom },
      breakdown: breakdown,
      byPurpose: byPurpose, byStakeholder: byStakeholder, byDepartment: byDepartment,
      relationships: relationships, outcomes: outcomes,
      zeroAreas: zeroAreas, attention: attention,
      narrative: { ai:false, summary:summary, highlights:highlights, recommendations:recs }
    };

    // ── AI narrative (Phase 2) - aggregated numbers only; cached; template fallback ──
    try {
      var aiKey = 'aiNarr_' + scopeKind + '_' + normDist_(scopeLabel).slice(0,40) + '_' + month.replace(/\s/g,'');
      var cached = cGet(aiKey);
      if (cached && cached.summary) {
        resp.narrative = { ai:true, summary:cached.summary, highlights:cached.highlights, recommendations:cached.recommendations };
      } else {
        var ai = aiReportNarrative(resp);
        if (ai && ai.summary) {
          resp.narrative = { ai:true, summary:ai.summary, highlights:ai.highlights, recommendations:ai.recommendations };
          cPut(aiKey, ai, 21600);   // 6 h - regenerated a few times/day at most
        }
      }
    } catch (aiErr) { /* keep template narrative */ }

    return resp;
  } catch (err) {
    return { success:false, message: err.message };
  }
}

