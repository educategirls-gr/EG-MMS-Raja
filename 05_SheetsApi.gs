// ------------------------------------------------------------
//  RUN THIS ONCE to create Drive folder under gr account
//  and get the new DRIVE_ROOT_ID to paste in Code.gs
// ------------------------------------------------------------
function setupDriveFolder() {
  var folderName = 'EG-GR-Meetings ' + STATE_NAME;
  var root = DriveApp.getRootFolder();
  var it = root.getFoldersByName(folderName);
  var folder = it.hasNext() ? it.next() : root.createFolder(folderName);
  folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  Logger.log('=== COPY THIS FOLDER ID ===');
  Logger.log('DRIVE_ROOT_ID = "' + folder.getId() + '"');
  Logger.log('Folder URL: ' + folder.getUrl());
}

// ------------------------------------------------------------
//  OTP - SEND
// ------------------------------------------------------------
// Editor helper: why is no OTP arriving? Three separate things can stop it and
// they look identical from the login page, so this reports all three at once.
// Sends nothing. Run LOGIN_debug('someone@educategirls.ngo').
// Editor helper: is Sheets refusing everything, or only our document?
// Tries a brand new throwaway spreadsheet FIRST, because if our document hangs
// it eats the whole six minutes and nothing after it would ever run. The
// throwaway is deleted again straight away.
// Editor helper: how big is each tab, without reading a single cell.
// getMaxRows/getLastRow are metadata, so this answers in a second even on a
// document that getDataRange().getValues() cannot get through. "empty tail" is
// the part that holds nothing and still gets dragged along on every read.
// ── Reading the document through the Sheets REST API ────────────────────
// SpreadsheetApp.openById builds the whole document in memory before it will
// answer, and on the night of 17 Sep 2026 it stopped being able to do that for
// this document at all: a one line script with no other code hung on it just as
// the app did, while a brand new sheet opened in a second. The REST API is a
// different road to the same data and asks only for the range named, so it can
// come back when the other cannot.
function sheetsApiGet_(range) {
  var url = 'https://sheets.googleapis.com/v4/spreadsheets/' + SPREADSHEET_ID +
            '/values/' + encodeURIComponent(range) + '?majorDimension=ROWS';
  var res = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) {
    // Hiding this cost an hour once. Whatever the API objects to, say it.
    Logger.log('Sheets API refused ' + range + ': HTTP ' + res.getResponseCode() +
               String.fromCharCode(10) + res.getContentText().slice(0, 400));
    return null;
  }
  var j = JSON.parse(res.getContentText());
  return j.values || [];
}

// The API's own error body, because "refused" told us nothing: a wrong tab name
// and a missing permission look identical from outside and need opposite fixes.
function sheetsApiRaw_(path) {
  var res = UrlFetchApp.fetch('https://sheets.googleapis.com/v4/spreadsheets/' + SPREADSHEET_ID + path, {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  return { code: res.getResponseCode(), body: res.getContentText() };
}

// ── Reading and writing the document without SpreadsheetApp ──────────────
// Switched on with SHEETS_API_on() and off again with SHEETS_API_off(), so the
// normal path comes straight back the moment openById works again. Nothing here
// changes what is stored or how; it is the same rows through a different door.
var SHEETS_API_KEY = 'USE_SHEETS_API';

function sheetsApiOn_() {
  try { return PropertiesService.getScriptProperties().getProperty(SHEETS_API_KEY) === 'on'; }
  catch (e) { return false; }
}
function SHEETS_API_on()  { PropertiesService.getScriptProperties().setProperty(SHEETS_API_KEY, 'on');
                            Logger.log('Reads and writes now go through the Sheets API.'); return 'on'; }
function SHEETS_API_off() { PropertiesService.getScriptProperties().deleteProperty(SHEETS_API_KEY);
                            Logger.log('Back to the normal SpreadsheetApp path.'); return 'off'; }

// Every row of a tab, the way getDataRange().getValues() would have given them.
// Rows the API returns are ragged, so they are padded out to a fixed width and
// the callers that index by column keep working unchanged.
function apiValues_(tabName, width) {
  var rows = sheetsApiGet_("'" + tabName + "'");
  if (rows === null) return null;
  var w = width || 40, out = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i] || [];
    while (r.length < w) r.push('');
    out.push(r);
  }
  return out;
}

function colLetter_(n) {
  var s = '';
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

// appendRow's replacement. The API appends after the last filled row of the
// tab, which is what appendRow does, so ordering and the row number match.
function apiAppend_(tabName, row) {
  var url = 'https://sheets.googleapis.com/v4/spreadsheets/' + SPREADSHEET_ID +
            '/values/' + encodeURIComponent("'" + tabName + "'!A1") +
            ':append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS';
  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: JSON.stringify({ values: [row] }),
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) return null;
  // "'Plan Meetings'!A413:X413" -> 413, so callers that then write one more cell
  // into that row know where it landed.
  var m = /![A-Z]+(\d+)/.exec((JSON.parse(res.getContentText()).updates || {}).updatedRange || '');
  return m ? parseInt(m[1], 10) : 0;
}

// Writing one cell, for the follow-up columns the save path fills in after.
function apiSetCell_(tabName, row, col, value) {
  var a1 = "'" + tabName + "'!" + colLetter_(col) + row;
  var url = 'https://sheets.googleapis.com/v4/spreadsheets/' + SPREADSHEET_ID +
            '/values/' + encodeURIComponent(a1) + '?valueInputOption=USER_ENTERED';
  var res = UrlFetchApp.fetch(url, {
    method: 'put',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: JSON.stringify({ values: [[value]] }),
    muteHttpExceptions: true
  });
  return res.getResponseCode() === 200;
}

// Editor helper: prove the three operations work before anything depends on them.
function SHEETS_API_selftest() {
  var out = [];
  var t = new Date().getTime();
  var rows = apiValues_(MEETINGS_SHEET, 24);
  out.push('read Plan Meetings : ' + (rows === null ? 'refused' : rows.length + ' rows') +
           ' in ' + (new Date().getTime() - t) + ' ms');
  t = new Date().getTime();
  var emp = apiValues_(EMPLOYEE_SHEET, 8);
  out.push('read Employee_DB   : ' + (emp === null ? 'refused' : emp.length + ' rows') +
           ' in ' + (new Date().getTime() - t) + ' ms');
  out.push('');
  out.push('Nothing was written. If both read, the API path is ready.');
  Logger.log(out.join(String.fromCharCode(10)));
  return out.join(' || ');
}

// Editor helper: ask the document what its tabs are actually called. This is a
// metadata call, so it comes back even while the document will not open.
function SHEET_apiTabs() {
  var t = new Date().getTime();
  var r = sheetsApiRaw_('?fields=properties.title,sheets.properties(title,gridProperties)');
  var out = ['HTTP ' + r.code + ' in ' + (new Date().getTime() - t) + ' ms'];
  if (r.code !== 200) {
    out.push(r.body.slice(0, 600));
  } else {
    var j = JSON.parse(r.body);
    out.push('Document: ' + (j.properties && j.properties.title));
    out.push('');
    (j.sheets || []).forEach(function(s) {
      var g = s.properties.gridProperties || {};
      out.push('  "' + s.properties.title + '"   ' + (g.rowCount || '?') + ' rows x ' + (g.columnCount || '?') + ' cols');
    });
  }
  Logger.log(out.join(String.fromCharCode(10)));
  return r.code;
}

// Editor helper: does the other road work? Reads five rows and reports.
function SHEET_apiTest() {
  var out = [];
  ['Employee', 'Plan Meetings'].forEach(function(name) {
    var t = new Date().getTime();
    try {
      var rows = sheetsApiGet_("'" + name + "'!A1:F5");
      out.push(name + ': ' + (rows === null ? 'refused' : rows.length + ' rows') +
               ' in ' + (new Date().getTime() - t) + ' ms');
      if (rows && rows.length) out.push('    first row: ' + rows[0].join(' | '));
    } catch (e) {
      out.push(name + ': FAILED after ' + (new Date().getTime() - t) + ' ms - ' + e.message);
    }
  });
  out.push('');
  out.push('Tab names must match exactly. If one says refused, tell me the real tab name.');
  Logger.log(out.join(String.fromCharCode(10)));
  return out.join(' || ');
}

// Fills the sign-in copy for EVERYONE, through the REST API, without
// SpreadsheetApp ever being asked to open the document. This is what makes
// other people able to log in while the document itself is unreachable.
function EMP_refreshViaApi(tabName) {
  tabName = tabName || EMPLOYEE_SHEET;   // the Run button passes nothing, so this default matters
  var rows = sheetsApiGet_("'" + tabName + "'");
  if (rows === null) {
    Logger.log('The API refused, or the tab name is wrong. Tab tried: ' + tabName);
    return 0;
  }
  var map = {}, n = 0;
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i] || [];
    var em = (r[4] || '').toString().trim().toLowerCase();
    if (!em) continue;
    var primaryDist = (r[0] || '').toString().trim();
    var districts = [primaryDist];
    (r[7] || '').toString().split(/[,;]/).forEach(function(x) {
      var d = x.toString().trim();
      if (d && districts.map(function(z){ return z.toLowerCase(); }).indexOf(d.toLowerCase()) === -1) districts.push(d);
    });
    map[em] = {
      district:    primaryDist,
      districts:   districts,
      block:       (r[1] || '').toString().trim(),
      name:        (r[2] || '').toString().trim(),
      designation: (r[3] || '').toString().trim(),
      email:       (r[4] || '').toString().trim(),
      role:        normalizeRole_(r[5]),
      zone:        (r[6] || '').toString().trim()
    };
    n++;
  }
  if (!n) { Logger.log('Read the tab but found no email addresses in column E. Tab: ' + tabName); return 0; }
  var chunks = empMirrorWrite_(map);
  Logger.log('Sign-in copy filled from the API: ' + n + ' people, ' + chunks + ' chunk(s).' +
             String.fromCharCode(10) + 'Everyone can sign in now.');
  return n;
}

function SHEET_sizes() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var out = [], worst = 0;
  ss.getSheets().forEach(function(sh) {
    var maxR = sh.getMaxRows(), lastR = sh.getLastRow();
    var maxC = sh.getMaxColumns(), lastC = sh.getLastColumn();
    var tail = maxR - lastR;
    if (tail > worst) worst = tail;
    out.push(pad_(sh.getName(), 26) +
             ' rows ' + pad_(lastR + ' of ' + maxR, 16) +
             ' cols ' + pad_(lastC + ' of ' + maxC, 10) +
             (tail > 1000 ? '   <-- ' + tail + ' empty rows to delete' : ''));
  });
  out.push('');
  out.push(worst > 1000 ? 'Delete the empty rows on the tabs marked above.'
                        : 'Every tab looks trim. The size is not the problem any more.');
  Logger.log(out.join(String.fromCharCode(10)));
  return worst;
}
function pad_(s, n) { s = String(s); while (s.length < n) s += ' '; return s; }

// Editor helper: removes the empty tail from every tab, using only row counts,
// never a data read. Preview first, then pass 'DELETE'. It never touches a row
// at or above getLastRow(), so nothing that holds anything can be removed.
function SHEET_trimTail(confirm) {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var log = [], total = 0;
  ss.getSheets().forEach(function(sh) {
    var maxR = sh.getMaxRows(), lastR = sh.getLastRow();
    var keep = Math.max(lastR, 1) + 50;        // a little room to append into
    if (maxR <= keep) { log.push(sh.getName() + ': already trim (' + maxR + ' rows)'); return; }
    var from = keep + 1, count = maxR - keep;
    total += count;
    if (confirm === 'DELETE') {
      sh.deleteRows(from, count);
      log.push(sh.getName() + ': deleted rows ' + from + '-' + maxR + '  (' + count + ' empty rows)');
    } else {
      log.push(sh.getName() + ': would delete rows ' + from + '-' + maxR + '  (' + count + ' empty rows)');
    }
  });
  log.push('');
  log.push(confirm === 'DELETE' ? ('Removed ' + total + ' empty rows in total.')
                                : ('Preview only. Run SHEET_trimTail("DELETE") to remove ' + total + ' empty rows.'));
  Logger.log(log.join(String.fromCharCode(10)));
  return total;
}

function SHEET_probe() {
  var out = [];

  var t1 = new Date().getTime();
  try {
    var tmp = SpreadsheetApp.create('EG probe ' + t1);
    tmp.getSheets()[0].getRange(1, 1).setValue('ok');
    var id = tmp.getId();
    out.push('A BRAND NEW SHEET : worked in ' + (new Date().getTime() - t1) + ' ms');
    try { DriveApp.getFileById(id).setTrashed(true); } catch (e0) {}
  } catch (e1) {
    out.push('A BRAND NEW SHEET : FAILED after ' + (new Date().getTime() - t1) + ' ms - ' + e1.message);
  }

  var t2 = new Date().getTime();
  try {
    var sh = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(EMPLOYEE_SHEET);
    out.push('OUR DOCUMENT      : opened, ' + (sh ? sh.getLastRow() + ' rows' : 'sheet missing') +
             ', in ' + (new Date().getTime() - t2) + ' ms');
  } catch (e2) {
    out.push('OUR DOCUMENT      : FAILED after ' + (new Date().getTime() - t2) + ' ms - ' + e2.message);
  }

  Logger.log(out.join(String.fromCharCode(10)));
  return out.join(' || ');
}

