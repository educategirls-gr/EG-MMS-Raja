// ------------------------------------------------------------
//  EMPLOYEE MASTER (public) - name/designation/district/block only
//  (no email/role). Powers the coverage & active/inactive reports.
// ------------------------------------------------------------
// The developer's own login carries a designation starting "Test". Its
// meetings are test data: they stay in the sheet and in the app's own lists,
// and are left out of everything the open portal, the monthly report and the
// chatbot count (3 Oct 2026). Who is a test profile comes from Employee_DB.
function isTestDesignation_(d) { return /^test/i.test((d || '').toString().trim()); }
function testEmailsFrom_(empRows) {
  var out = {};
  for (var i = 1; i < (empRows || []).length; i++) {
    if (!isTestDesignation_(empRows[i][3])) continue;
    var e = (empRows[i][4] || '').toString().trim().toLowerCase();
    if (e) out[e] = 1;
  }
  return out;
}
// Meeting ids filed by a test profile. Every meeting starts as a plan row and
// a conducted row carries the email too, so the two sheets cover them all.
function testMeetingIds_(testEmails) {
  var ids = {};
  if (!Object.keys(testEmails || {}).length) return ids;
  [MEETINGS_SHEET, CONDUCTED_SHEET].forEach(function(name) {
    var rows = sheetRows_(name) || [];
    for (var i = 1; i < rows.length; i++) {
      if (testEmails[(rows[i][4] || '').toString().trim().toLowerCase()]) ids[(rows[i][0] || '').toString().trim()] = 1;
    }
  });
  return ids;
}

function getEmployeeMaster() {
  try {
    var cacheKey = 'empMaster';
    var hit = cGet(cacheKey);
    if (hit) return hit;
    var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName(EMPLOYEE_SHEET);
    var out   = { success: true, employees: [] };
    if (sheet) {
      var data = sheet.getDataRange().getValues();
      // Cols: District(0) Block(1) Name(2) Designation(3) Email(4) Role(5) Zone(6)
      for (var i = 1; i < data.length; i++) {
        var name = (data[i][2] || '').toString().trim();
        if (!name) continue;
        if (isTestDesignation_(data[i][3])) continue;   // the developer's test login
        out.employees.push({
          name:        name,
          designation: (data[i][3] || '').toString().trim(),
          district:    officialDistrict_(data[i][0]),
          block:       (data[i][1] || '').toString().trim()
        });
      }
    }
    cPut(cacheKey, out, C_TTL_DROP);
    return out;
  } catch(err) { return { success: false, message: err.message }; }
}

function getReportData() {
  try {
    var cacheKey = 'reportData';
    var hit = cGet(cacheKey);
    if (hit) return hit;

    var ss  = SpreadsheetApp.openById(SPREADSHEET_ID);

    // email → block map
    var emp = ss.getSheetByName(EMPLOYEE_SHEET);
    var blockMap = {}, testEmails = {};
    if (emp) {
      var ed = (sheetRows_(EMPLOYEE_SHEET) || []);
      testEmails = testEmailsFrom_(ed);
      for (var i = 1; i < ed.length; i++) {
        var em = (ed[i][4] || '').toString().trim().toLowerCase();
        if (em) blockMap[em] = (ed[i][1] || '').toString().trim(); // B = Block
      }
    }
    function blk(email) { return blockMap[(email || '').toString().trim().toLowerCase()] || ''; }

    var meetings = [];

    // 1. Plan Meetings - Planned / Follow-up only
    var plan = ss.getSheetByName(MEETINGS_SHEET);
    if (plan) {
      var pd = (sheetRows_(MEETINGS_SHEET) || []);
      for (var a = 1; a < pd.length; a++) {
        if (!pd[a][0]) continue;
        var st = (pd[a][13] || 'Planned').toString();
        if (st !== 'Planned' && st !== 'Follow-up') continue;
        meetings.push({
          meetingId:(pd[a][0]||'').toString(), district:(pd[a][1]||'').toString(),
          block: blk(pd[a][4]), employeeName:(pd[a][2]||'').toString(), post:(pd[a][3]||'').toString(),
          status: st, date: fmtDateVal(pd[a][5]), conductDate:'',
          meetingType:(pd[a][8]||'').toString(), stakeholderName:(pd[a][9]||'').toString(),
          stakeholderPost:(pd[a][10]||'').toString(), stakeholderBlock:(pd[a][COL_PLAN_SKBLOCK-1]||'').toString(), purpose:(pd[a][11]||'').toString(),
          momUrl:'', photoUrl:'', colleagueName:(pd[a][17]||'').toString()
        });
      }
    }

    // 2. Conducted
    var cS = ss.getSheetByName(CONDUCTED_SHEET);
    if (cS) {
      var cd = (sheetRows_(CONDUCTED_SHEET) || []);
      for (var b = 1; b < cd.length; b++) {
        if (!cd[b][0]) continue;
        meetings.push({
          meetingId:(cd[b][0]||'').toString(), district:(cd[b][1]||'').toString(),
          block: blk(cd[b][4]), employeeName:(cd[b][2]||'').toString(), post:(cd[b][3]||'').toString(),
          status:'Conducted', date: fmtDateVal(cd[b][13]), conductDate: fmtDateVal(cd[b][13]),
          meetingType:(cd[b][8]||'').toString(), stakeholderName:(cd[b][9]||'').toString(),
          stakeholderPost:(cd[b][10]||'').toString(), stakeholderBlock:(cd[b][COL_CON_SKBLOCK-1]||'').toString(), outcome:(cd[b][COL_CON_OUTCOME-1]||'').toString(), purpose:(cd[b][11]||'').toString(),
          momUrl:(cd[b][17]||'').toString(), photoUrl:(cd[b][16]||'').toString(),
          govtMom:(cd[b][21]||'').toString(),
          priority:(cd[b][22]||'').toString(), flag:(cd[b][23]||'').toString(), nextAction:(cd[b][24]||'').toString(),
          escalate:(cd[b][25]||'').toString(), category:(cd[b][26]||'').toString(),
          colleagueName:(cd[b][18]||'').toString()
        });
      }
    }

    // 3. Postponed
    var xS = ss.getSheetByName(POSTPONED_SHEET);
    if (xS) {
      var xd = (sheetRows_(POSTPONED_SHEET) || []);
      for (var c = 1; c < xd.length; c++) {
        if (!xd[c][0]) continue;
        meetings.push({
          meetingId:(xd[c][0]||'').toString(), district:(xd[c][1]||'').toString(),
          block: blk(xd[c][3]), employeeName:(xd[c][2]||'').toString(), post:'',
          status:'Postponed', date: fmtDateVal(xd[c][8] || xd[c][7]), conductDate:'',
          meetingType:'', stakeholderName:(xd[c][4]||'').toString(),
          stakeholderPost:(xd[c][5]||'').toString(), purpose:(xd[c][6]||'').toString(),
          momUrl:'', photoUrl:'', colleagueName:''
        });
      }
    }

    // 4. Cancelled
    var zS = ss.getSheetByName(CANCELLED_SHEET);
    if (zS) {
      var zd = (sheetRows_(CANCELLED_SHEET) || []);
      for (var d = 1; d < zd.length; d++) {
        if (!zd[d][0]) continue;
        meetings.push({
          meetingId:(zd[d][0]||'').toString(), district:(zd[d][1]||'').toString(),
          block: blk(zd[d][4]), employeeName:(zd[d][2]||'').toString(), post:(zd[d][3]||'').toString(),
          status:'Cancelled', date: fmtDateVal(zd[d][5]), conductDate:'',
          meetingType:(zd[d][8]||'').toString(), stakeholderName:(zd[d][9]||'').toString(),
          stakeholderPost:(zd[d][10]||'').toString(), stakeholderBlock:(zd[d][COL_PLAN_SKBLOCK-1]||'').toString(), purpose:(zd[d][11]||'').toString(),
          momUrl:'', photoUrl:'', colleagueName:(zd[d][13]||'').toString()
        });
      }
    }

    // One meeting, one row. These four sheets are event logs, not one ledger:
    // a meeting postponed and then held is written in both, and until the
    // duplicate guards went in, a save that never reported back could leave two
    // conducted rows for the same meeting. Counting them flat made the portal's
    // district, team and stakeholder pages disagree with its own Overview,
    // which reads the current state of each meeting from the plan sheet.
    // Stakeholder Type (department) from the plan row, or else the conducted row.
    var deptOf = {};
    [[MEETINGS_SHEET, COL_PLAN_DEPT], [CONDUCTED_SHEET, COL_CON_DEPT]].forEach(function(x) {
      var rows = sheetRows_(x[0]) || [];
      for (var r = 1; r < rows.length; r++) {
        var did = (rows[r][0] || '').toString().trim(), dv = (rows[r][x[1] - 1] || '').toString().trim();
        if (did && dv && !deptOf[did]) deptOf[did] = dv;
      }
    });
    meetings.forEach(function(m) { m.department = deptOf[(m.meetingId || '').toString().trim()] || ''; });
    // The Postponed tab has no meeting type and no official's block. The plan
    // row has both, and the Overview counts types and scopes blocks from it,
    // so a postponed meeting takes them from there (4 Dec 2026).
    var planOf = {}, planRows = sheetRows_(MEETINGS_SHEET) || [];
    for (var pr = 1; pr < planRows.length; pr++) {
      var pid = (planRows[pr][0] || '').toString().trim();
      if (pid && !planOf[pid]) planOf[pid] = planRows[pr];
    }
    meetings.forEach(function(m) {
      var pRow = planOf[(m.meetingId || '').toString().trim()];
      if (!pRow || m.status !== 'Postponed') return;
      if (!m.meetingType)      m.meetingType      = (pRow[8] || '').toString();
      if (!m.stakeholderBlock) m.stakeholderBlock = (pRow[COL_PLAN_SKBLOCK - 1] || '').toString();
    });
    // Every meeting under its district's official name, rows written before included.
    meetings.forEach(function(m) { m.district = officialDistrict_(m.district); });

    // The developer's test meetings stay out of the portal and the reports.
    var testIds = testMeetingIds_(testEmails);
    meetings = meetings.filter(function(m) { return !testIds[(m.meetingId || '').toString().trim()]; });

    var STATUS_RANK = { 'Conducted':4, 'Cancelled':3, 'Postponed':2, 'Follow-up':1, 'Planned':1 };
    var byId = {}, idOrder = [];
    meetings.forEach(function(m) {
      var id = (m.meetingId || '').toString().trim();
      if (!id) return;
      if (!byId[id]) { byId[id] = m; idOrder.push(id); return; }
      // The furthest a meeting actually got wins. Between two rows at the same
      // stage the later one wins, which is the corrected note when an officer
      // wrote it twice.
      if ((STATUS_RANK[m.status] || 0) >= (STATUS_RANK[byId[id].status] || 0)) byId[id] = m;
    });
    meetings = idOrder.map(function(id) { return byId[id]; });

    var out = { success: true, meetings: meetings };
    cPut(cacheKey, out, C_TTL_LIVE);
    return out;
  } catch(err) { return { success:false, message: err.message }; }
}

function getDistrictReport(district) {
  try {
    if (!district) return { success: false, message: 'District required.' };
    var ss       = SpreadsheetApp.openById(SPREADSHEET_ID);
    var distLow  = district.trim().toLowerCase();

    // ── Totals from Plan Meetings ──────────────────────────────
    var planSheet = ss.getSheetByName(MEETINGS_SHEET);
    var totals    = { total:0, conducted:0, planned:0, cancelled:0, postponed:0 };
    if (planSheet && planSheet.getLastRow() > 1) {
      var pd = planSheet.getDataRange().getValues();
      for (var i = 1; i < pd.length; i++) {
        if (normDist_(pd[i][1]) !== normDist_(distLow)) continue;
        totals.total++;
        var st = (pd[i][13]||'Planned').toString().trim().toLowerCase();
        if      (st === 'conducted') totals.conducted++;
        else if (st === 'planned')   totals.planned++;
        else if (st === 'cancelled') totals.cancelled++;
        else if (st === 'postponed') totals.postponed++;
      }
    }

    // ── Conducted Meetings (full detail) ──────────────────────
    var cSheet   = ss.getSheetByName(CONDUCTED_SHEET);
    var conducted = [];
    var postMap   = {}; // post → { count, empMap: { name→count } }

    if (cSheet && cSheet.getLastRow() > 1) {
      var cd = cSheet.getDataRange().getValues();
      for (var ci = 1; ci < cd.length; ci++) {
        if (normDist_(cd[ci][1]) !== normDist_(distLow)) continue;

        var emp  = (cd[ci][2]  || '').toString().trim();
        var post = (cd[ci][3]  || '').toString().trim();

        // post-wise map
        if (!postMap[post]) postMap[post] = { count:0, empMap:{} };
        postMap[post].count++;
        postMap[post].empMap[emp] = (postMap[post].empMap[emp] || 0) + 1;

        conducted.push({
          meetingId:       (cd[ci][0]  || '').toString(),
          employeeName:    emp,
          post:            post,
          conductDate:     fmtDateVal(cd[ci][13]),
          stakeholderName: (cd[ci][9]  || '').toString(),
          stakeholderPost: (cd[ci][10] || '').toString(),
          purpose:         (cd[ci][11] || '').toString(),
          meetingType:     (cd[ci][8]  || '').toString(),
          momUrl:          (cd[ci][17] || '').toString(),
          photoUrl:        (cd[ci][16] || '').toString(),
          colleagueName:   (cd[ci][18] || '').toString()
        });
      }
    }

    // sort conducted: newest first
    conducted.sort(function(a,b){ return b.conductDate.localeCompare(a.conductDate); });

    // build byPost array
    var byPost = [];
    for (var p in postMap) {
      var emps = [];
      for (var en in postMap[p].empMap) emps.push({ name:en, count:postMap[p].empMap[en] });
      emps.sort(function(a,b){ return b.count - a.count; });
      byPost.push({ post:p, count:postMap[p].count, employees:emps });
    }
    byPost.sort(function(a,b){ return b.count - a.count; });

    return {
      success:   true,
      district:  district,
      totals:    totals,
      byPost:    byPost,
      conducted: conducted
    };
  } catch(err) {
    return { success: false, message: err.message };
  }
}

// ------------------------------------------------------------
//  ALL CONDUCTED REPORTS - paginated list for dashboard
//  State user sees all districts; others see own district only
// ------------------------------------------------------------
function getAllReports(email) {
  try {
    var repKey = 'rep_' + email.trim().toLowerCase();
    var repHit = cGet(repKey);
    if (repHit) return repHit;

    var ss        = SpreadsheetApp.openById(SPREADSHEET_ID);
    var userEmail = email.trim().toLowerCase();

    var cSheet = ss.getSheetByName(CONDUCTED_SHEET);
    if (!cSheet || cSheet.getLastRow() <= 1) return { success: true, reports: [] };

    var cd      = cSheet.getDataRange().getValues();
    var reports = [];
    for (var i = 1; i < cd.length; i++) {
      // Show only this user's own conducted meetings (col 4 = employee email)
      var rowEmail = (cd[i][4] || '').toString().trim().toLowerCase();
      if (rowEmail !== userEmail) continue;
      var dist = (cd[i][1] || '').toString().trim();
      reports.push({
        meetingId:       (cd[i][0]  || '').toString(),
        district:        dist,
        employeeName:    (cd[i][2]  || '').toString(),
        post:            (cd[i][3]  || '').toString(),
        originalDate:    fmtDateVal(cd[i][5]),
        meetingType:     (cd[i][8]  || '').toString(),
        stakeholderName: (cd[i][9]  || '').toString(),
        stakeholderPost: (cd[i][10] || '').toString(),
        purpose:         (cd[i][11] || '').toString(),
        conductDate:     fmtDateVal(cd[i][13]),
        keyPoints:       (cd[i][15] || '').toString(),
        momUrl:          (cd[i][17] || '').toString(),
        photoUrl:        (cd[i][16] || '').toString(),
        colleagueName:   (cd[i][18] || '').toString(),
        colleaguePost:   (cd[i][19] || '').toString()
      });
    }
    // Newest first
    reports.sort(function(a, b) { return b.conductDate.localeCompare(a.conductDate); });
    var repResult = { success: true, reports: reports };
    cPut(repKey, repResult, C_TTL_LIVE);
    return repResult;
  } catch(err) {
    return { success: false, message: err.message };
  }
}

// ------------------------------------------------------------
//  EMPLOYEE LOOKUP
// ------------------------------------------------------------
// ------------------------------------------------------------
//  DASHBOARD STATS - cards & reports data
// ------------------------------------------------------------
// ── Analytics inside the app, cut to the person's districts ─────────────
// Inside the app every login saw the whole state's analytics (team feedback,
// 6 Oct 2026). Alok: "jo district ka login kare uske district ka, State wala
// pure state ka". So with scoped=1 and a token the three portal calls answer
// for the signed-in person's districts only: their district plus any
// additional ones (column H) for District and Field, the zone for a Zone
// lead, everything for State. Their own meetings filed elsewhere (a State-
// level district such as JAIPUR) count too. The open portal, report.html on
// its own, is unchanged and still shows everything.
// 17 Nov 2026, Alok: a block officer (Field) sees their own block(s) only, the
// same rule as Block Meetings: the official sits in one of their blocks
// (Stakeholder Block) or the officer who holds it works there, plus their own
// meetings wherever filed. A Field row with no block keeps the district view.
// District leads still see every block of their districts, State everything.
var VIEW_SCOPED_ACTIONS = { getDashboardStats: 1, getReportData: 1, getEmployeeMaster: 1 };
function viewScope_(session) {
  var role = (session && session.role || '').toString();
  if (role === 'State') return null;   // the whole state
  var ds = [];
  if (role === 'Zone') ds = (ZONE_DISTRICTS[findZoneKey_(session.zone || '')] || []).slice();
  else ds = (session.districts && session.districts.length) ? session.districts.slice() : [session.district];
  var set = {}, names = [];
  ds.forEach(function(d) {
    var k = normDist_(d);
    if (k && !set[k]) { set[k] = 1; names.push(d.toString().trim()); }
  });
  var email = (session.email || '').toString().trim().toLowerCase(), blocks = null, blockNames = [];
  if (role === 'Field') {
    // The sheet, not the sign-in: a block changed in Employee_DB counts at once.
    var me = getEmployeeByEmail(email) || session;
    var bs = blockSet_(me.block || session.block);
    if (Object.keys(bs).length) { blocks = bs; blockNames = Object.keys(bs); }
  }
  return { districts: set, names: names, email: email, blocks: blocks, blockNames: blockNames };
}
// skBlock: the official's block. offBlock: the block(s) of the officer who
// holds the meeting, as Employee_DB has them (comma list).
function inBlockScope_(scope, skBlock, offBlock) {
  if (!scope || !scope.blocks) return true;
  if (scope.blocks[blockKey_(skBlock)]) return true;
  var ob = blockSet_(offBlock);
  for (var k in ob) if (scope.blocks[k]) return true;
  return false;
}
function inViewScope_(scope, district, email, skBlock, offBlock) {
  if (!scope) return true;
  if (email && email.toString().trim().toLowerCase() === scope.email) return true;   // their own, wherever filed
  if (!scope.districts[normDist_(district)]) return false;
  return inBlockScope_(scope, skBlock, offBlock);
}
// The portal's meeting list carries no email, so the person's own meetings
// are found by id in the plan and conducted rows.
function ownMeetingIds_(email) {
  var ids = {};
  [MEETINGS_SHEET, CONDUCTED_SHEET].forEach(function(name) {
    var rows = sheetRows_(name) || [];
    for (var i = 1; i < rows.length; i++) {
      if ((rows[i][4] || '').toString().trim().toLowerCase() === email) ids[(rows[i][0] || '').toString().trim()] = 1;
    }
  });
  return ids;
}
function scopeReportData_(full, scope) {
  if (!full || full.success === false || !scope) return full;
  var own = ownMeetingIds_(scope.email), out = {};
  for (var k in full) out[k] = full[k];
  out.meetings = (full.meetings || []).filter(function(m) {
    if (own[(m.meetingId || '').toString().trim()]) return true;
    return !!scope.districts[normDist_(m.district)] && inBlockScope_(scope, m.stakeholderBlock, m.block);
  });
  out.scope = scope.names;
  if (scope.blocks) out.scopeBlocks = scope.blockNames;
  return out;
}
function scopeEmployees_(full, scope) {
  if (!full || full.success === false || !scope) return full;
  var out = {};
  for (var k in full) out[k] = full[k];
  out.employees = (full.employees || []).filter(function(e) {
    return !!scope.districts[normDist_(e.district)] && inBlockScope_(scope, '', e.block);
  });
  out.scope = scope.names;
  if (scope.blocks) out.scopeBlocks = scope.blockNames;
  return out;
}

function getDashboardStats(email, allDistricts, activeDistrict, scope) {
  try {
    var statKey = 'stats_' + email.trim().toLowerCase() + '_' + (allDistricts ? '1' : '0') + '_' + (activeDistrict || '').toString().trim().toLowerCase();
    // A scoped answer is not kept: a save in the district clears only the
    // saver's keys, and the lead must see it at once. The rows themselves come
    // from the shared sheet copies, so working it out again is quick.
    var statHit = scope ? null : cGet(statKey);
    if (statHit) return statHit;

    var ss  = SpreadsheetApp.openById(SPREADSHEET_ID);
    var emp = getEmployeeByEmail(email);
    var userRole     = emp ? (emp.role     || 'Field') : 'Field';
    // activeDistrict (from the switcher) overrides the user's primary when filtering
    var userDistrict = (activeDistrict || (emp ? emp.district : '') || '').toString();
    var isState      = !scope && (allDistricts || (userRole === 'State'));
    var offBlocks = (scope && scope.blocks) ? officerBlockMap_() : null;   // email -> officer's block(s)
    function keepRow(dist, rowEmail, skBlock) {
      if (scope) return inViewScope_(scope, dist, rowEmail, skBlock,
                                     offBlocks ? offBlocks[(rowEmail || '').toString().trim().toLowerCase()] : '');
      return isState || normDist_(dist) === normDist_(userDistrict);
    }

    // ── Plan Meetings ──────────────────────────────────────────
    var planSheet = ss.getSheetByName(MEETINGS_SHEET);
    var planData  = (planSheet && planSheet.getLastRow() > 1) ? (sheetRows_(MEETINGS_SHEET) || []) : [];

    var testE   = testEmailsFrom_(sheetRows_(EMPLOYEE_SHEET) || []);   // the developer's test meetings are left out
    var distMap = {};   // district → {total,conducted,planned,cancelled,postponed}
    var typeMap = {};
    var purpMap = {};
    var deptMap = {}, deptNone = 0;   // department → {total,conducted}; meetings without one
    var monthMap= {};   // "MMM YYYY" → conducted count
    // A meeting is counted in the month it was held (4 Dec 2026). The plan row
    // keeps the date it was planned for, so one planned for 30 Nov and held on
    // 2 Dec was shown under November, and the Overview's month bar did not
    // match the meetings listed when it is opened. The conducted row's date is
    // used when there is one (the later row when there are two, as in
    // getReportData); a plan row without one keeps its own date.
    var heldMonth = {}, heldRows = sheetRows_(CONDUCTED_SHEET) || [];
    for (var hm = 1; hm < heldRows.length; hm++) {
      var hId = (heldRows[hm][0] || '').toString().trim(), hDate = fmtDateVal(heldRows[hm][13]).split(' ');
      if (hId && hDate.length === 3) heldMonth[hId] = hDate[1] + ' ' + hDate[2];
    }

    for (var i = 1; i < planData.length; i++) {
      var row    = planData[i];
      var dist   = (row[1]  || '').toString().trim();
      var status = (row[13] || 'Planned').toString().trim().toLowerCase();
      var type   = meetingTypeOf_(row[8]);
      var purp   = (row[11] || '').toString().trim();
      var dateV  = row[5];

      if (!keepRow(dist, row[4], row[COL_PLAN_SKBLOCK - 1])) continue;
      if (testE[(row[4] || '').toString().trim().toLowerCase()]) continue;

      var offD = officialDistrict_(dist);   // old and official spelling count as one
      var dKey = offD.charAt(0).toUpperCase() + offD.slice(1).toLowerCase();
      if (!distMap[dKey]) distMap[dKey] = {total:0,conducted:0,planned:0,cancelled:0,postponed:0};
      distMap[dKey].total++;
      if      (status === 'conducted') distMap[dKey].conducted++;
      // A follow-up is a planned meeting that came out of an earlier one. It was
      // counted in the total but in none of the four buckets, so the cards on
      // the portal added up to eleven less than the total they sat under.
      else if (status === 'planned' || status === 'follow-up') distMap[dKey].planned++;
      else if (status === 'cancelled') distMap[dKey].cancelled++;
      else if (status === 'postponed') distMap[dKey].postponed++;

      if (type) typeMap[type] = (typeMap[type] || 0) + 1;
      if (purp) purpMap[purp] = (purpMap[purp] || 0) + 1;
      var dept = (row[COL_PLAN_DEPT - 1] || '').toString().trim();
      if (dept) {
        if (!deptMap[dept]) deptMap[dept] = { total:0, conducted:0 };
        deptMap[dept].total++;
        if (status === 'conducted') deptMap[dept].conducted++;
      } else deptNone++;

      var held = status === 'conducted' ? heldMonth[(row[0] || '').toString().trim()] : '';
      if (held) monthMap[held] = (monthMap[held] || 0) + 1;
      else if (status === 'conducted' && dateV) {
        var d = new Date(dateV);
        if (!isNaN(d)) {
          var mk = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()] + ' ' + d.getFullYear();
          monthMap[mk] = (monthMap[mk] || 0) + 1;
        }
      }
    }

    // totals
    var totals = {total:0, conducted:0, planned:0, cancelled:0, postponed:0};
    var distArr = [];
    for (var d2 in distMap) {
      var dm = distMap[d2];
      totals.total     += dm.total;
      totals.conducted += dm.conducted;
      totals.planned   += dm.planned;
      totals.cancelled += dm.cancelled;
      totals.postponed += dm.postponed;
      distArr.push({name:d2, total:dm.total, conducted:dm.conducted, planned:dm.planned, cancelled:dm.cancelled, postponed:dm.postponed});
    }
    distArr.sort(function(a,b){ return a.name.localeCompare(b.name); });

    // type array
    var typeArr = [];
    for (var t in typeMap) typeArr.push({name:t, count:typeMap[t]});
    typeArr.sort(function(a,b){ return b.count - a.count; });

    // purpose array
    var purpArr = [];
    for (var p in purpMap) purpArr.push({name:p, count:purpMap[p]});
    purpArr.sort(function(a,b){ return b.count - a.count; });

    // department array, most conducted first
    var deptArr = [];
    for (var dp in deptMap) deptArr.push({ name:dp, total:deptMap[dp].total, conducted:deptMap[dp].conducted });
    deptArr.sort(function(a,b){ return (b.conducted - a.conducted) || (b.total - a.total) || a.name.localeCompare(b.name); });

    // month trend (last 6)
    var monthArr = [];
    for (var m in monthMap) monthArr.push({month:m, count:monthMap[m]});

    // ── Conducted Meetings - enriched stats + recent ──────────────
    var cSheet      = ss.getSheetByName(CONDUCTED_SHEET);
    var recent      = [];
    var empSet      = {};     // unique employee names
    var stkPostMap  = {};     // stakeholder post → count
    var dtfCount    = 0;      // Group Meeting conducted
    var momReady    = 0;      // meetings with MoM doc link

    if (cSheet && cSheet.getLastRow() > 1) {
      var cd = (sheetRows_(CONDUCTED_SHEET) || []);
      // Forward pass - collect stats
      for (var ci = 1; ci < cd.length; ci++) {
        var cr      = cd[ci];
        var cdist   = (cr[1]||'').toString().trim();
        if (!keepRow(cdist, cr[4], cr[COL_CON_SKBLOCK - 1])) continue;
        if (testE[(cr[4] || '').toString().trim().toLowerCase()]) continue;
        var cEmp    = (cr[2] ||'').toString().trim();
        var cType   = meetingTypeOf_(cr[8]);
        var cStkP   = (cr[10]||'').toString().trim();
        var cMom    = (cr[17]||'').toString().trim();
        if (cEmp)  empSet[cEmp] = true;
        if (cStkP) stkPostMap[cStkP] = (stkPostMap[cStkP] || 0) + 1;
        if (cType.toLowerCase().indexOf('group') !== -1) dtfCount++;
        if (cMom)  momReady++;
      }
      // Reverse pass - collect recent 8
      for (var ri = cd.length - 1; ri >= 1 && recent.length < 8; ri--) {
        var rr    = cd[ri];
        if (!(rr[0] || '').toString().trim()) continue;   // trailing blank rows are not meetings
        var rdist = (rr[1]||'').toString().trim();
        if (!keepRow(rdist, rr[4], rr[COL_CON_SKBLOCK - 1])) continue;
        if (testE[(rr[4] || '').toString().trim().toLowerCase()]) continue;
        recent.push({
          meetingId:       (rr[0] ||'').toString(),
          district:        (rr[1] ||'').toString(),
          employeeName:    (rr[2] ||'').toString(),
          post:            (rr[3] ||'').toString(),
          stakeholderName: (rr[9] ||'').toString(),
          stakeholderPost: (rr[10]||'').toString(),
          department:      (rr[COL_CON_DEPT-1]||'').toString(),
          purpose:         (rr[11]||'').toString(),
          meetingType:     (rr[8] ||'').toString(),
          conductDate:     fmtDateVal(rr[13])
        });
      }
    }

    // Top stakeholder post
    var topStkPost = '-'; var topStkCount = 0;
    for (var sp in stkPostMap) {
      if (stkPostMap[sp] > topStkCount) { topStkCount = stkPostMap[sp]; topStkPost = sp; }
    }

    var statsResult = {
      success:             true,
      role:                userRole,
      district:            userDistrict,
      totals:              totals,
      districts:           distArr,
      byType:              typeArr,
      byPurpose:           purpArr,
      byDepartment:        deptArr,
      deptNotRecorded:     deptNone,
      monthTrend:          monthArr,
      recentConducted:     recent,
      activeEmployees:     Object.keys(empSet).length,
      dtfSessions:         dtfCount,
      momReady:            momReady,
      topStakeholderPost:  topStkPost,
      topStakeholderCount: topStkCount
    };
    if (scope) { statsResult.scope = scope.names; if (scope.blocks) statsResult.scopeBlocks = scope.blockNames; return statsResult; }
    cPut(statKey, statsResult, C_TTL_LIVE);
    return statsResult;
  } catch(err) {
    return { success: false, message: err.message };
  }
}

