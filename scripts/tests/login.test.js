// Signing in, end to end, through the REAL router (doGet / doPost) and the real
// sign-in code, with only Google's services faked (7 Dec 2026). Written before
// Code.gs was split into numbered files, so the split can be shown not to
// touch sign-in: this test must pass on Code.gs whole and on the split files.
// It covers both ways in: a code by email (sendOTP, verifyOTP) and a password
// (setPassword, loginPassword), the session they give, and the refusals.
// The sign-in path crosses files once split: router, sign-in, employee
// lookup, the employee copy and the cache.
//   node scripts/tests/login.test.js
const vm = require('vm'), crypto = require('crypto');

const cache = {}, props = {}, mail = [];
const noop = () => {};
const F = 'seema.pankaj@educategirls.ngo';      // Field, in the sign-in copy
const S = 'brajeshkumar.sinha@educategirls.ngo';// State, in the sign-in copy
const emp = {
  [F]: { district: 'BARAN', districts: ['BARAN'], block: 'ATRU', name: 'Seema Pankaj', designation: 'Program Coordinator', role: 'Field', email: F },
  [S]: { district: '', districts: [], block: '', name: 'Brajesh Kumar Sinha', designation: 'SoH', role: 'State', email: S } };
props.EMP_MIRROR_N = '1';
props.EMP_MIRROR_0 = JSON.stringify(emp);
const sheets = {
  'Employee_DB': [['District','Block','Employee Name','Designation','Email','Role','Zone','Additional Districts'],
    ['BARAN', 'ATRU', 'Seema Pankaj', 'Program Coordinator', F, 'Field', '', ''],
    ['', '', 'Brajesh Kumar Sinha', 'SoH', S, 'State', '', '']] };
function sheet(rows) {
  return { getDataRange: () => ({ getValues: () => rows.map(r => r.slice()) }), getLastRow: () => rows.length,
           getRange: (r, c) => ({ getValue: () => (rows[r - 1] || [])[c - 1], getValues: () => rows.slice(r - 1).map(x => [x[c - 1]]) }) };
}
let uuid = 0;
const ctx = {
  console, Logger: { log: noop },
  MailApp: { sendEmail: (o) => mail.push(o), getRemainingDailyQuota: () => 100 },
  Session: { getScriptTimeZone: () => 'Asia/Kolkata' },
  Utilities: {
    formatDate: (d) => String(d), sleep: noop, getUuid: () => 'uuid-' + (++uuid),
    DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
    computeDigest: (alg, s) => Array.from(crypto.createHash(alg).update(s, 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
    base64Encode: (bytes) => Buffer.from(bytes.map(b => b & 255)).toString('base64') },
  LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: noop, releaseLock: noop }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ setMimeType() { return this; }, text: s }) },
  CacheService: { getScriptCache: () => ({ get: (k) => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; }, remove: (k) => { delete cache[k]; },
    removeAll: (ks) => ks.forEach(k => delete cache[k]), putAll: (o) => Object.assign(cache, o),
    getAll: (ks) => { const o = {}; ks.forEach(k => { if (k in cache) o[k] = cache[k]; }); return o; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); },
    getProperties: () => Object.assign({}, props), deleteProperty: (k) => { delete props[k]; } }) },
  SpreadsheetApp: { flush: noop, openById: () => ({ getSheetByName: (n) => sheets[n] ? sheet(sheets[n]) : null }) },
};
vm.createContext(ctx);
require('./gs-source').run(ctx);

let fails = 0;
const ok = (label, cond, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + label + (cond ? '' : '   ' + (extra || ''))); if (!cond) fails++; };
const get  = (p) => JSON.parse(ctx.doGet({ parameter: p }).text);
const post = (p, body) => JSON.parse(ctx.doPost({ parameter: p, postData: { contents: JSON.stringify(body) } }).text);

// 1. A code by email.
let r = get({ action: 'sendOTP', email: ' Seema.Pankaj@educategirls.ngo ' });
ok('sendOTP: someone in the sheet gets a code', r.success === true && mail.length === 1, JSON.stringify(r));
const otp = cache['OTP_' + F];
ok('sendOTP: a six-digit code, kept for 10 minutes', /^\d{6}$/.test(otp || ''));
ok('sendOTP: the email carries that code', mail[0] && mail[0].to === F && mail[0].body.indexOf(otp) > 0);
ok('sendOTP: another domain is refused', get({ action: 'sendOTP', email: 'x@gmail.com' }).success === false && mail.length === 1);
ok('sendOTP: someone not in the sheet is refused', get({ action: 'sendOTP', email: 'nobody@educategirls.ngo' }).success === false && mail.length === 1);

r = get({ action: 'verifyOTP', email: F, otp: '000000' === otp ? '111111' : '000000' });
ok('verifyOTP: a wrong code is refused', r.success === false && /Invalid OTP/.test(r.message), JSON.stringify(r));
r = get({ action: 'verifyOTP', email: F, otp: otp });
ok('verifyOTP: the right code signs in', r.success === true && !!r.token && r.role === 'Field' && r.district === 'BARAN' && r.name === 'Seema Pankaj', JSON.stringify(r));
const tok = r.token;
ok('verifyOTP: a session is kept for the token', !!cache['SESSION_' + tok] && JSON.parse(cache['SESSION_' + tok]).email === F);
ok('verifyOTP: the code is used up', !cache['OTP_' + F]);
const again = get({ action: 'verifyOTP', email: F, otp: otp });
ok('verifyOTP: the same code again at once gets the same answer (lost reply)', again.success === true && again.token === tok);

// 2. The session works inside the app.
r = get({ action: 'getPlanDistricts', token: tok });
ok('with the token: an action that needs sign-in answers', Array.isArray(r) && r.indexOf('BARAN') >= 0, JSON.stringify(r).slice(0, 120));
r = get({ action: 'getPlanDistricts', token: 'not-a-token' });
ok('without a real token: AUTH_REQUIRED', r.success === false && r.message === 'AUTH_REQUIRED');

// 3. A password.
r = post({ action: 'setPassword', token: tok }, { password: 'short' });
ok('setPassword: too short is refused', r.success === false);
r = post({ action: 'setPassword', token: tok }, { password: 'Baran#Atru2026' });
ok('setPassword: a good one is saved', r.success === true && !!props['PW_' + F], JSON.stringify(r));
ok('setPassword: only salt and hash are kept, not the password', props['PW_' + F].indexOf('Baran#Atru2026') < 0 && props['PW_' + F].split('$').length === 2);
r = post({ action: 'loginPassword', email: F }, { password: 'Baran#Atru2026' });
ok('loginPassword: the right password signs in', r.success === true && !!r.token && r.role === 'Field' && r.email === F, JSON.stringify(r));
ok('loginPassword: its token works like a code sign-in', Array.isArray(get({ action: 'getPlanDistricts', token: r.token })));
r = post({ action: 'loginPassword', email: F }, { password: 'wrong-one-1' });
ok('loginPassword: a wrong password is refused', r.success === false && /incorrect/.test(r.message));
r = post({ action: 'loginPassword', email: S }, { password: 'Baran#Atru2026' });
ok('loginPassword: someone with no password yet gets the same refusal', r.success === false && /incorrect/.test(r.message));
r = get({ action: 'loginPassword', email: F, password: 'Baran#Atru2026' });
ok('loginPassword: a password in the URL is not accepted', r.success === false);
for (let i = 0; i < 5; i++) post({ action: 'loginPassword', email: F }, { password: 'wrong-' + i + '-xx' });
r = post({ action: 'loginPassword', email: F }, { password: 'Baran#Atru2026' });
ok('loginPassword: after 5 wrong tries it waits, even for the right one', r.success === false && /Too many/.test(r.message), JSON.stringify(r));

// 4. A State login.
mail.length = 0;
get({ action: 'sendOTP', email: S });
r = get({ action: 'verifyOTP', email: S, otp: cache['OTP_' + S] });
ok('State: signs in with a code', r.success === true && r.role === 'State', JSON.stringify(r));

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks pass');
process.exit(fails ? 1 : 0);
