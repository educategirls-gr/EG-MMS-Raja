// ============================================================
//  EG GR Reporting System - Main Backend
//  Google Apps Script | Bound to Employee_DB Spreadsheet
// ============================================================

// Rajasthan's own sheet, uploaded 1 Oct 2026. Nothing here is shared with UP.
var SPREADSHEET_ID   = '1s-fVYmuzyQXXByCy3nvzCP0Ekn8dmymhJgXZZILmAbY';   // EG-MMS Rajasthan
var EMPLOYEE_SHEET   = 'Employee_DB';
var MEETINGS_SHEET   = 'Plan Meetings';
var CONDUCTED_SHEET  = 'Conducted Meetings';
var POSTPONED_SHEET  = 'Postponed Meetings';
var CANCELLED_SHEET  = 'Cancelled Meetings';
var DRIVE_ROOT_ID    = '1JcXdxbyTL97cvnQ3bgH-B323rLIKGjVL'; // Rajasthan meetings Drive folder (gr@educategirls.ngo)
var OTP_EXPIRY_SEC   = 600;
var ALLOWED_DOMAIN   = 'educategirls.ngo';

// The system's name (13 Oct 2026, Alok): GEMS – Government Engagement
// Management System; it was EG-MMS, the Meeting Management System. Emails,
// the MoM, the calendar and the chatbot take it from here, the pages from
// docs/state.js.
var APP_SHORT = 'GEMS';
var APP_NAME  = 'Government Engagement Management System';

// The state this copy of the system serves, and where its website lives. Every
// email, the monthly report and the AI prompts take the name from here. There
// is a copy per state (Uttar Pradesh, and Rajasthan since 1 Oct 2026), and
// someone with access to two of them gets codes and reports from both, so each
// says which it is. A new state's copy changes these two lines and
// docs/state.js, nothing else.
var STATE_NAME = 'Rajasthan';
var SITE_HOST  = 'raj.dataimpact.in';

