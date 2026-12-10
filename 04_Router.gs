// ------------------------------------------------------------
//  ENTRY POINT
// ------------------------------------------------------------
// ------------------------------------------------------------
//  API HANDLER - called from GitHub Pages frontend via fetch()
// ------------------------------------------------------------
function doPost(e) {
  return apiResponse(e, 'POST');
}

// Admin allowlist - only these emails can call destructive/import actions
var ADMIN_EMAILS = ['gr@educategirls.ngo'];
function isAdmin_(email) {
  email = (email || '').toString().trim().toLowerCase();
  for (var i = 0; i < ADMIN_EMAILS.length; i++) {
    if (ADMIN_EMAILS[i].toLowerCase() === email) return true;
  }
  return false;
}

// ── Maintenance switch ──────────────────────────────────────────────────
// When SpreadsheetApp cannot open the document, every request that needs it
// holds an execution for its full six minutes. Other people's open tabs keep
// sending those requests, so the script never gets a free slot and even work
// that needs no sheet at all cannot run. This turns the sheet-backed actions
// away at the door in a few milliseconds, which lets the queue drain.
//
// Signing in is deliberately still allowed: it reads the copy in Script
// Properties, not the document, so it costs nothing and nobody is locked out.
//
//   MAINT_on()   turn it on      MAINT_off()   turn it off
var MAINT_KEY = 'MAINTENANCE_MODE_2';   // renamed so the old 'on' from the outage cannot linger
var MAINT_ALLOWED = { sendOTP:1, verifyOTP:1, getPlanDistricts:1, getDropdownData:1 };

function maintOn_() {
  try { return PropertiesService.getScriptProperties().getProperty(MAINT_KEY) === 'on'; }
  catch (e) { return false; }
}
function MAINT_on() {
  PropertiesService.getScriptProperties().setProperty(MAINT_KEY, 'on');
  Logger.log('Maintenance ON. Sign-in still works; anything that reads the sheet is turned away at once.');
  return 'on';
}
function MAINT_off() {
  PropertiesService.getScriptProperties().deleteProperty(MAINT_KEY);
  Logger.log('Maintenance OFF. Everything is served normally again.');
  return 'off';
}

function apiResponse(e, method) {
  IS_WEB_REQUEST = true;   // somebody is waiting at a screen for this one
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : '';
  var result;
  try {
    var body = {}, bodyBroken = false;
    // The front door delivers a POST without its body often enough to be the
    // commonest complaint about saving: the script then sees no date, no name,
    // no purpose and rightly refuses. Nothing is written when that happens, so
    // the honest answer is to say the body never arrived and let the browser
    // send it again, rather than making someone press Save a second time and
    // wonder what they did wrong.
    if (method === 'POST' && (!e.postData || !e.postData.contents)) bodyBroken = true;
    if (method === 'POST' && e.postData && e.postData.contents) {
      // A truncated or malformed body used to fall through as {} and the write
      // went ahead anyway, stamping the session fields onto an otherwise empty
      // row. Refuse instead: a request that did not arrive must not become a
      // half meeting in the sheet.
      try { body = JSON.parse(e.postData.contents); } catch(pe) { body = {}; bodyBroken = true; }
    }
    var token  = (e && e.parameter && e.parameter.token) ? e.parameter.token : '';
    // getDashboardStats / getDistrictReport are public - power the open
    // State Analytics Portal (report.html), which needs no login.
    var PUBLIC = { sendOTP: 1, verifyOTP: 1, loginPassword: 1, getDashboardStats: 1, getDistrictReport: 1, getReportData: 1, getEmployeeMaster: 1 };
    var ADMIN  = { bulkUpdateEmployeeDB: 1, importFromSource: 1, peekSourceSheet: 1 };
    // Writes and heavy requests that the pages send only as a POST. Sign-in is
    // deliberately not in this list: it is left exactly as it is.
    var POST_ONLY = { saveMeeting:1, updateMeeting:1, conductMeeting:1, postponeMeeting:1, cancelMeeting:1, uploadGovtMom:1,
                      askMeetings:1, transcribeVoice:1, sendMeetingFeedback:1, staffSave:1, staffRemove:1, staffSetAccess:1,
                      adminListChange:1 };

    // Turned away at the door while the document is unreachable, so the queue
    // can empty. Signing in is on the allowed list and keeps working.
    if (maintOn_() && !MAINT_ALLOWED[action]) {
      result = { success:false, message:'The system is being repaired right now. Please try again in a little while. Nothing you have saved is affected.' };
    } else if (bodyBroken) {
      result = { success:false, message:'BODY_MISSING' };
    } else if (method !== 'POST' && POST_ONLY[action]) {
      // The pages only ever send these as a POST. Google's front door
      // sometimes answers a POST with a redirect the browser follows as a GET:
      // the action and token survive in the URL, the body does not. Run as-is
      // it wrote half rows (a conduct with no meeting id) or answered as if
      // nothing had been asked. BODY_MISSING makes the page send it again.
      result = { success:false, message:'BODY_MISSING' };
    } else if (PUBLIC[action]) {
      // ── No auth required ──────────────────────────────────────
      // Except that inside the app the analytics ask with scoped=1 and the
      // person's token, and get only their own districts (see viewScope_).
      var vSess = null, vScope = null, vAsk = (e.parameter.scoped === '1') && VIEW_SCOPED_ACTIONS[action];
      if (vAsk) {
        vSess = getSession(token);
        if (vSess) {
          vScope = viewScope_(vSess);
          try { CacheService.getScriptCache().put('SESSION_' + token, JSON.stringify(vSess), 3600); } catch(se) {}
        }
      }
      if      (vAsk && !vSess)                 result = { success: false, message: 'AUTH_REQUIRED' };
      else if (vScope && action === 'getDashboardStats') result = getDashboardStats(vSess.email, false, '', vScope);
      else if (vScope && action === 'getReportData')     result = scopeReportData_(getReportData(), vScope);
      else if (vScope && action === 'getEmployeeMaster') result = scopeEmployees_(getEmployeeMaster(), vScope);
      else if (action === 'sendOTP')           result = sendOTP(e.parameter.email || '');
      else if (action === 'verifyOTP')         result = verifyOTP(e.parameter.email || '', e.parameter.otp || '');
      else if (action === 'loginPassword')      result = loginPassword(e.parameter.email || '', (body.password || ''));   // body only: a password must never reach a log through the URL
      else if (action === 'getDashboardStats') result = getDashboardStats(e.parameter.email || '', e.parameter.all === '1');
      else if (action === 'getDistrictReport') result = getDistrictReport(e.parameter.district || '');
      else if (action === 'getReportData')     result = getReportData();
      else if (action === 'getEmployeeMaster') result = getEmployeeMaster();
    } else {
      // ── Auth required: identity comes from the session token, ──
      //    NOT from client-supplied params (prevents spoofing)
      var session = getSession(token);
      if (!session) {
        result = { success: false, message: 'AUTH_REQUIRED' };
      } else if (ADMIN[action] && !isAdmin_(session.email)) {
        result = { success: false, message: 'ADMIN_ONLY' };
      } else {
        // Sliding expiry: refresh 1-hour TTL on every authenticated call
        try { CacheService.getScriptCache().put('SESSION_' + token, JSON.stringify(session), 3600); } catch(se) {}
        var role = (session.role || '').toString();

        if      (action === 'setPassword')          result = setPassword(session.email, (body.password || ''));
        else if (action === 'getDropdownData')      result = getDropdownData(session.email);
        else if (action === 'getMyMeetings')        result = getMyMeetings(session.email);
        else if (action === 'getAllMyMeetings')     result = getAllMyMeetings(session.email);
        else if (action === 'getMonthlyReport')     result = getMonthlyReport(session, e.parameter.month || '');
        else if (action === 'getMeetingPrep')       result = getMeetingPrep(session, e.parameter.meetingId || '');
        else if (action === 'getDistrictEmployees') result = getDistrictEmployees(resolveActiveDistrict_(session, e.parameter.district), session.email);
        else if (action === 'getAllEmployees')      result = getAllEmployees(session.email);
        else if (action === 'getZoneTeamEmployees') result = getZoneTeamEmployees(session.zone, session.email);
        else if (action === 'getPlanDistricts')     result = getPlanDistricts(session.role, session.zone, (session.districts && session.districts.length) ? session.districts : [session.district]);
        else if (action === 'getDistrictAllMeetings') {
          // Active district: own/charge districts for District role; any for State.
          // Block officers see their own block (getBlockAllMeetings), not the district.
          result = (role === 'Field') ? { success: false, message: 'FORBIDDEN' }
                 : getDistrictAllMeetings(resolveActiveDistrict_(session, e.parameter.district));
        }
        else if (action === 'getBlockAllMeetings')  result = getBlockAllMeetings(session);
        else if (action === 'getStateAllMeetings')  result = (role === 'State')
                                                       ? getStateAllMeetings()
                                                       : { success: false, message: 'FORBIDDEN' };
        else if (action === 'getZoneAllMeetings') {
          // Zone role locked to own zone; State may query any zone
          var zn = (role === 'State') ? (e.parameter.zone || session.zone) : session.zone;
          result = (role === 'Zone' || role === 'State')
                     ? getZoneAllMeetings(zn)
                     : { success: false, message: 'FORBIDDEN' };
        }
        // These three only ever come as a POST, and the page never sends them
        // with the main field empty. Google's front door sometimes turns a
        // POST into a GET on a redirect: the action and token survive in the
        // URL, the body does not, and bodyBroken only looks at POSTs. So an
        // empty question, recording or feedback means the request lost its
        // body on the way. BODY_MISSING makes the page send it again, where
        // answering "please type a question" to someone who just did would not.
        // (saveMeeting's "the meeting details did not arrive" is the same thing.)
        else if (action === 'askMeetings')                 result = body.question ? askMeetings(session, body.question, body.history || [])
                                                                                  : { success:false, message:'BODY_MISSING' };
        else if (action === 'transcribeVoice')             result = body.audio ? transcribeVoice(session, body.audio, body.mime || '')
                                                                               : { success:false, message:'BODY_MISSING' };
        else if (action === 'sendMeetingFeedback')         result = (body.meetingId && body.text) ? sendMeetingFeedback(session, body.meetingId, body.text, body.reqId)
                                                                                               : { success:false, message:'BODY_MISSING' };
        else if (action === 'getDashboardStats')    result = getDashboardStats(session.email, e.parameter.all === '1', resolveActiveDistrict_(session, e.parameter.district));
        else if (action === 'getDistrictReport') {
          result = getDistrictReport(resolveActiveDistrict_(session, e.parameter.district));
        }
        else if (action === 'getAllReports')        result = getAllReports(session.email);
        else if (action === 'deleteMeeting')        result = deleteMeeting(e.parameter.meetingId || '', session.email);
        else if (action === 'saveMeeting') {
          // Stamp identity from session - fixes attribution + blank district.
          // District = the active/charge district requested by the client, validated against
          // the user's authorized list (so a dual-charge lead files under the right district).
          body.email = session.email; body.employeeName = session.name;
          body.district = resolveActiveDistrict_(session, body.district); body.designation = session.designation; body.block = session.block;
          result = saveMeeting(body);
        }
        else if (action === 'updateMeeting') {
          body.district = resolveActiveDistrict_(session, body.district);
          result = updateMeeting(session, body);
        }
        else if (action === 'conductMeeting')   { body.email = session.email; result = conductMeeting(body); }
        else if (action === 'uploadGovtMom')    { result = uploadGovtMom(body, session); }
        else if (action === 'postponeMeeting')  { body.email = session.email; result = postponeMeeting(body); }
        else if (action === 'cancelMeeting')    { body.email = session.email; result = cancelMeeting(body); }
        else if (action === 'updateMeetingStatus') result = updateMeetingStatus(body.meetingId || '', body);
        else if (action === 'clearMyCache')     result = clearMyCache(session.email);
        // Staff Manage page: each checks isStaffAdmin_ itself (FORBIDDEN otherwise).
        else if (action === 'staffList')        result = staffList(session);
        else if (action === 'staffSave')        result = body.rec ? staffSave(session, body) : { success:false, message:'BODY_MISSING' };
        else if (action === 'staffRemove')      result = body.email ? staffRemove(session, body) : { success:false, message:'BODY_MISSING' };
        else if (action === 'staffSetAccess')   result = body.email ? staffSetAccess(session, body) : { success:false, message:'BODY_MISSING' };
        // Admin page, Lists (10 Dec 2026): each checks listsAllowed_ itself (owners only for now).
        else if (action === 'adminLists')       result = adminLists(session);
        else if (action === 'adminListChange')  result = body.list ? adminListChange(session, body) : { success:false, message:'BODY_MISSING' };
        else if (action === 'bulkUpdateEmployeeDB') result = bulkUpdateEmployeeDB(body.rows || []);
        else if (action === 'peekSourceSheet')  result = peekSourceSheet(e.parameter.sourceId || '', e.parameter.sheetIndex || '0');
        else if (action === 'importFromSource') result = importFromSource(e.parameter.sourceId || '', e.parameter.sheetIndex || '0');
        else                                    result = { success: false, message: 'Unknown action: ' + action };
      }
    }
  } catch(err) {
    result = { success: false, message: err.message };
  }
  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

// ------------------------------------------------------------
//  TEST FUNCTION - Run this once from GAS editor to authorize MailApp
// ------------------------------------------------------------
function authorizeMailApp() {
  MailApp.sendEmail({
    to: Session.getActiveUser().getEmail(),
    subject: APP_SHORT + ' - MailApp Authorization Successful',
    body: 'MailApp is now authorized. Colleague notifications will work.'
  });
  Logger.log('MailApp authorized successfully.');
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : '';
  if (action) return apiResponse(e, 'GET');

  var page  = (e && e.parameter && e.parameter.page)  ? e.parameter.page  : 'login';
  var token = (e && e.parameter && e.parameter.token) ? e.parameter.token : '';

  var execUrl = ScriptApp.getService().getUrl();

  if (page === 'dashboard') {
    var userData = token ? getSession(token) : null;

    if (!userData) {
      var loginTmpl = HtmlService.createTemplateFromFile('Index');
      loginTmpl.execUrl = execUrl;
      return loginTmpl.evaluate()
        .setTitle(APP_SHORT + ' – ' + APP_NAME)
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    }

    // Refresh session so active users stay logged in (reset 1-hour TTL)
    CacheService.getScriptCache().put('SESSION_' + token, JSON.stringify(userData), 3600);

    var tmpl = HtmlService.createTemplateFromFile('MeetingForm');
    tmpl.execUrl     = execUrl;
    tmpl.sessionJson = JSON.stringify({
      token:       token,
      email:       userData.email,
      name:        userData.name,
      district:    userData.district,
      districts:   userData.districts || [userData.district],
      block:       userData.block,
      designation: userData.designation,
      role:        userData.role
    });

    return tmpl.evaluate()
      .setTitle(APP_SHORT + ' – ' + APP_NAME)
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  var loginTmpl = HtmlService.createTemplateFromFile('Index');
  loginTmpl.execUrl = execUrl;
  return loginTmpl.evaluate()
    .setTitle(APP_SHORT + ' – ' + APP_NAME)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// Include helper for Stylesheet.html
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

// ------------------------------------------------------------
//  RUN THIS ONCE FROM EDITOR TO AUTHORIZE PERMISSIONS
// ------------------------------------------------------------
function authorizeApp() {
  SpreadsheetApp.openById(SPREADSHEET_ID).getName();
  getRootMeetingsFolder().getName();
  MailApp.getRemainingDailyQuota();
  Logger.log('Authorization successful.');
}

