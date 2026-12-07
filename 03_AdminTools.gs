// ------------------------------------------------------------
//  DEMO / PRESENTATION HELPER - Run from GAS editor
//  Sheet mein role change karne ke baad ye run karo
//  Turant cache clear hoga - logout/login ke baad naya role dikhega
// ------------------------------------------------------------
function clearCacheForDemo() {
  var email = DEMO_EMAIL;
  invalidateUser(email);
  CacheService.getScriptCache().remove('stateMtg_all');
  Logger.log('✅ Cache cleared for: ' + email + ' - ab logout karke login karo');
}

// ------------------------------------------------------------
//  DEMO ROLE SWITCHERS - Run ONE of these from the GAS editor,
//  then Logout + Login in the app. Role badal jayega + cache
//  clear ho jayega automatically. Sheet manually edit nahi karni.
//  (Email niche DEMO_EMAIL mein set hai)
// ------------------------------------------------------------
var DEMO_EMAIL = 'alok.mohan@educategirls.ngo';   // Rajasthan test user (Testing Head)

function demoSetField()    { setDemoRole_('Field');    }
function demoSetDistrict() { setDemoRole_('District'); }
function demoSetState()    { setDemoRole_('State');    }

function setDemoRole_(role) {
  var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(EMPLOYEE_SHEET);
  var data  = sheet.getDataRange().getValues();
  var found = false;
  for (var i = 1; i < data.length; i++) {
    if ((data[i][4] || '').toString().trim().toLowerCase() === DEMO_EMAIL.toLowerCase()) {
      sheet.getRange(i + 1, 6).setValue(role); // col F = Role
      found = true;
      break;
    }
  }
  if (!found) { Logger.log('❌ Email not found: ' + DEMO_EMAIL); return; }

  // Clear caches so the new role + meetings show immediately
  invalidateUser(DEMO_EMAIL.toLowerCase());
  var c = CacheService.getScriptCache();
  ['stateMtg_all','allEmp'].forEach(function(k){ c.remove(k); });

  Logger.log('✅ Role set to "' + role + '" for ' + DEMO_EMAIL +
             '\n👉 Ab app mein LOGOUT karke LOGIN karo.');
}

// ------------------------------------------------------------
//  GRANT ADDITIONAL DISTRICT CHARGE - Run ONCE from GAS editor
//  Gives a user charge of one or more extra districts (beyond their
//  primary). Writes to the "Additional Districts" column (col H) in
//  Employee_DB and clears their cache so it applies on next login.
//  To reuse for someone else, just edit the two lines below and re-run.
// ------------------------------------------------------------
function setupDualCharge() {
  // Each entry: [identifier, extra district(s)] - identifier can be an EMAIL
  // (contains '@') or the exact employee NAME. extra MUST match the exact
  // district name used in Employee_DB / meeting sheets (e.g. "JALOR", not
  // "JALORE"; "BALOTARA"). Only the listed rows are touched - other
  // people's existing charge in col H is left untouched.
  var GRANTS = [
    // ['someone@educategirls.ngo', 'BARAN, JHALAWAR']
  ];

  var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(EMPLOYEE_SHEET);
  if (!sheet) { return '❌ Employee sheet not found: ' + EMPLOYEE_SHEET; }

  var COL_H = 8;   // H = Additional Districts (A=1 … G=7 Zone, H=8)
  if (!sheet.getRange(1, COL_H).getValue()) {
    sheet.getRange(1, COL_H).setValue('Additional Districts');
  }

  var data  = sheet.getDataRange().getValues();
  var cache = CacheService.getScriptCache();
  var out = [];
  GRANTS.forEach(function(g) {
    var id      = (g[0] || '').toString().trim().toLowerCase();
    var byEmail = id.indexOf('@') !== -1;
    var extra   = g[1] || '';
    for (var i = 1; i < data.length; i++) {
      var rowEmail = (data[i][4] || '').toString().trim().toLowerCase();
      var rowName  = (data[i][2] || '').toString().trim().toLowerCase();
      if ((byEmail && rowEmail === id) || (!byEmail && rowName === id)) {
        sheet.getRange(i + 1, COL_H).setValue(extra);
        try { cache.remove('emp_' + rowEmail); } catch(e) {}
        var msg = '✅ ' + (data[i][2] || '') + ' (' + (data[i][0] || '') + ' + ' + extra + ')  [cache cleared]';
        Logger.log(msg); out.push(msg);
        return;
      }
    }
    var nf = '❌ Not found in Employee sheet: ' + g[0];
    Logger.log(nf); out.push(nf);
  });
  Logger.log('🔄 Done. Ask these users to LOGOUT and LOGIN again.');
  return out.join('\n') + '\n🔄 Done - user should LOGOUT and LOGIN again.';
}

// ------------------------------------------------------------
//  CHANGE PRIMARY DISTRICT - Run ONCE from GAS editor
//  Corrects a user's home district (col A) in Employee_DB + clears cache.
//  Only the listed rows are touched. District MUST be the exact spelling
//  used across the system (e.g. "JALOR", "BALOTARA").
// ------------------------------------------------------------
function setPrimaryDistrict() {
  // [identifier (email preferred, or exact name), new primary district]
  var CHANGES = [
    // ['someone@educategirls.ngo', 'UDAIPUR']
  ];

  var ss    = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(EMPLOYEE_SHEET);
  if (!sheet) return '❌ Employee sheet not found: ' + EMPLOYEE_SHEET;

  var data  = sheet.getDataRange().getValues();
  var cache = CacheService.getScriptCache();
  var out = [];
  CHANGES.forEach(function(c) {
    var id      = (c[0] || '').toString().trim().toLowerCase();
    var byEmail = id.indexOf('@') !== -1;
    var dist    = c[1] || '';
    for (var i = 1; i < data.length; i++) {
      var rowEmail = (data[i][4] || '').toString().trim().toLowerCase();
      var rowName  = (data[i][2] || '').toString().trim().toLowerCase();
      if ((byEmail && rowEmail === id) || (!byEmail && rowName === id)) {
        var old = (data[i][0] || '').toString();
        sheet.getRange(i + 1, 1).setValue(dist);   // col A = District
        try { cache.remove('emp_' + rowEmail); } catch(e) {}
        var msg = '✅ ' + (data[i][2] || '') + ': ' + old + ' → ' + dist + '  [cache cleared]';
        Logger.log(msg); out.push(msg);
        return;
      }
    }
    var nf = '❌ Not found in Employee sheet: ' + c[0];
    Logger.log(nf); out.push(nf);
  });
  return out.join('\n') + '\n🔄 Done - user should LOGOUT and LOGIN again.';
}

// ------------------------------------------------------------
//  NORMALIZE DISTRICTS - Run ONCE from GAS editor
//  Trims + UPPERCASEs the district column in Employee_DB and all
//  4 meeting sheets so spelling/casing is consistent everywhere.
//  Only touches the district column; nothing else is modified.
// ------------------------------------------------------------
function normalizeAllDistricts() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var report = {};
  normalizeDistrictColumn_(ss, EMPLOYEE_SHEET,  0, report); // Employee_DB → col A
  normalizeDistrictColumn_(ss, MEETINGS_SHEET,  1, report); // Plan       → col B
  normalizeDistrictColumn_(ss, CONDUCTED_SHEET, 1, report);
  normalizeDistrictColumn_(ss, POSTPONED_SHEET, 1, report);
  normalizeDistrictColumn_(ss, CANCELLED_SHEET, 1, report);

  // Clear all caches so the cleaned data shows immediately
  try { CacheService.getScriptCache().remove('stateMtg_all'); } catch(e){}
  try { CacheService.getScriptCache().remove('allEmp'); } catch(e){}
  try {
    allDistrictNames_().forEach(function(d){ CacheService.getScriptCache().remove('distMtg_' + normDist_(d).toLowerCase()); });
  } catch(e){}

  Logger.log(JSON.stringify(report, null, 2));
  return report;
}

function normalizeDistrictColumn_(ss, sheetName, colIdx, report) {
  var sh = ss.getSheetByName(sheetName);
  if (!sh) { report[sheetName] = 'SHEET NOT FOUND'; return; }
  var lastRow = sh.getLastRow();
  if (lastRow < 2) { report[sheetName] = 'no data rows'; return; }
  var rng  = sh.getRange(2, colIdx + 1, lastRow - 1, 1);
  var vals = rng.getValues();
  var changed = 0;
  for (var i = 0; i < vals.length; i++) {
    var orig = (vals[i][0] || '').toString();
    var norm = orig.trim().toUpperCase();
    if (norm !== orig) { vals[i][0] = norm; changed++; }
  }
  rng.setValues(vals);
  report[sheetName] = changed + ' of ' + vals.length + ' rows normalized';
}

// ------------------------------------------------------------
//  DIAGNOSTIC - district column audit across all meeting sheets
//  Returns a summary of district values so we can see why a
//  district filter (e.g. SITAPUR) shows fewer meetings than expected.
// ------------------------------------------------------------
// Canonicalize role names so typos/variants map to the 4 system roles.
// "Zonal" / "Zonal Lead" → "Zone"; case-corrects State/District/Field/Zone.
function normalizeRole_(raw) {
  var r = (raw || 'Field').toString().trim();
  var lc = r.toLowerCase();
  if (lc.indexOf('zone') === 0 || lc.indexOf('zonal') === 0) return 'Zone';
  if (lc === 'state')    return 'State';
  if (lc === 'district') return 'District';
  if (lc === 'field')    return 'Field';
  return r;
}

function diagnoseZoneTeam() {
  var EMAIL = DEMO_EMAIL;
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(EMPLOYEE_SHEET);
  var data = sheet.getDataRange().getValues();
  // Cols: District(0) Block(1) Name(2) Desig(3) Email(4) Role(5) Zone(6)
  var me = null, roleCount = {}, zoneCount = {};
  for (var i = 1; i < data.length; i++) {
    var em = (data[i][4]||'').toString().trim().toLowerCase();
    var role = (data[i][5]||'(blank)').toString().trim();
    var zone = (data[i][6]||'(blank)').toString().trim();
    roleCount[role] = (roleCount[role]||0)+1;
    zoneCount[zone] = (zoneCount[zone]||0)+1;
    if (em === EMAIL.toLowerCase()) {
      me = { district:data[i][0], block:data[i][1], name:data[i][2], desig:data[i][3], email:data[i][4], role:data[i][5], zone:data[i][6] };
    }
  }
  Logger.log('MY ROW: ' + JSON.stringify(me));
  Logger.log('ROLE counts: ' + JSON.stringify(roleCount));
  Logger.log('ZONE counts: ' + JSON.stringify(zoneCount));
  if (me) {
    CacheService.getScriptCache().remove('zoneEmp_' + (me.zone||'').toString().trim().toUpperCase());
    var res = getZoneTeamEmployees(me.zone, me.email);
    Logger.log('getZoneTeamEmployees("' + me.zone + '") → ' + res.length + ' people');
    Logger.log('Names: ' + res.map(function(r){return r.name + ' [' + r.district + '/' + (r._email)+']';}).join('  |  '));
  }
  return me;
}

function diagnoseDistricts() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheets = [MEETINGS_SHEET, CONDUCTED_SHEET, POSTPONED_SHEET, CANCELLED_SHEET];
  var out = {};
  sheets.forEach(function(name) {
    var sh = ss.getSheetByName(name);
    if (!sh) { out[name] = 'SHEET NOT FOUND'; return; }
    var data = sh.getDataRange().getValues();
    var counts = {};
    for (var i = 1; i < data.length; i++) {
      var d = (data[i][1] || '(blank)').toString().trim();
      counts[d] = (counts[d] || 0) + 1;
    }
    out[name] = counts;
  });
  Logger.log(JSON.stringify(out, null, 2));
  return out;
}

// ------------------------------------------------------------
//  AUTHORIZE ALL SERVICES - Run this once from GAS editor
//  to grant all required permissions (Spreadsheet, Drive, Mail)
// ------------------------------------------------------------
function authorizeAll() {
  try {
    // 1. Spreadsheet access
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    Logger.log('✅ Spreadsheet: ' + ss.getName());

    // 2. Drive access
    var folder = getRootMeetingsFolder();
    Logger.log('✅ Drive folder: ' + folder.getName() + ' (' + folder.getId() + ')');

    // 3. Mail access
    var quota = MailApp.getRemainingDailyQuota();
    Logger.log('✅ Mail quota remaining: ' + quota);

    // 4. Session / user
    Logger.log('✅ Running as: ' + Session.getEffectiveUser().getEmail());

    Logger.log('🎉 All services authorized successfully!');
  } catch(e) {
    Logger.log('❌ Error: ' + e.message);
  }
}

