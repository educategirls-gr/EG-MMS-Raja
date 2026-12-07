function LOGIN_debug(email) {
  var out = [];
  email = (email || DEMO_EMAIL).toString().trim().toLowerCase();

  // 1. Mail quota. Once this hits zero MailApp throws and no code can go out,
  //    however healthy everything else is. It resets on a rolling 24 hours.
  var quota = 'could not read';
  try { quota = MailApp.getRemainingDailyQuota(); } catch (e) { quota = 'ERROR: ' + e.message; }
  out.push('Mail left today: ' + quota);

  // 2. Is this person still in the employee sheet? sendOTP refuses first if not.
  var emp = null;
  try { emp = getEmployeeByEmail(email); } catch (e2) { out.push('employee lookup ERROR: ' + e2.message); }
  out.push('Employee found: ' + (emp ? (emp.name + '  role ' + emp.role + '  district ' + emp.district) : 'NO - sendOTP would refuse'));

  // 3. What is running on a timer. A job that has started failing every hour is
  //    the usual reason a script runs out of room to answer anything.
  try {
    var ts = ScriptApp.getProjectTriggers();
    out.push('Triggers installed: ' + ts.length);
    ts.forEach(function(t) { out.push('     ' + t.getHandlerFunction()); });
  } catch (e3) { out.push('triggers ERROR: ' + e3.message); }

  // 4. Is a code already sitting in the cache for this person, unused?
  try {
    var held = CacheService.getScriptCache().get('OTP_' + email);
    out.push('Code waiting in cache: ' + (held ? 'yes, and it is still valid' : 'no'));
  } catch (e4) { out.push('cache ERROR: ' + e4.message); }

  Logger.log(out.join(String.fromCharCode(10)));
  return out.join(' | ');
}

// ── Password sign-in ────────────────────────────────────────────────────
// A code by email needs two slow round trips through a front door that has been
// taking half a minute, and every fresh code kills the one before it, so a
// person who presses the button again while waiting is left holding a dead
// code. A password needs one trip and nothing expires. The code stays, for the
// first sign-in and for anyone who has forgotten theirs.
//
// The password itself is never stored. Each person gets their own random salt,
// and only the salt and the SHA-256 of salt+password are kept. Nobody reading
// the stored values, this script's author included, can work back to it.
var PW_MIN_LEN   = 8;
var PW_MAX_TRIES = 5;          // per email, per window
var PW_WINDOW_S  = 900;        // 15 minutes
var PW_OBVIOUS = {
  'password':1, 'password1':1, '12345678':1, '123456789':1, '1234567890':1,
  'qwertyui':1, 'educategirls':1, 'educate123':1, 'abcd1234':1, 'admin123':1
};

function pwHash_(salt, password) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + password, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(raw);
}
function pwKey_(email) { return 'PW_' + email.trim().toLowerCase(); }

function pwStored_(email) {
  try { return PropertiesService.getScriptProperties().getProperty(pwKey_(email)); }
  catch (e) { return null; }
}

// Called by someone who has already proved who they are with a code, so the
// session token is the authority here, not anything the browser says.
function setPassword(email, password) {
  password = (password || '').toString();
  if (password.length < PW_MIN_LEN) {
    return { success: false, message: 'Please choose at least ' + PW_MIN_LEN + ' characters.' };
  }
  if (PW_OBVIOUS[password.toLowerCase()]) {
    return { success: false, message: 'That one is too easy to guess. Please choose another.' };
  }
  if (password.toLowerCase() === email.split('@')[0].toLowerCase()) {
    return { success: false, message: 'Please do not use your own name as the password.' };
  }
  try {
    var salt = Utilities.getUuid();
    PropertiesService.getScriptProperties().setProperty(pwKey_(email), salt + '$' + pwHash_(salt, password));
    CacheService.getScriptCache().remove('PWTRY_' + email.trim().toLowerCase());
    return { success: true, message: 'Password saved. You can sign in with it from now on.' };
  } catch (e) {
    return { success: false, message: 'Could not save the password. Please try again.' };
  }
}

// Public, so it is rate limited: anyone at all can reach this URL, and without
// a limit a machine could work through passwords at its leisure.
function loginPassword(email, password) {
  email = (email || '').toString().trim().toLowerCase();
  password = (password || '').toString();
  if (!email || !password) return { success: false, message: 'Please enter your email and password.' };

  var cache = CacheService.getScriptCache();
  var tkey  = 'PWTRY_' + email;
  var tries = parseInt(cache.get(tkey) || '0', 10);
  if (tries >= PW_MAX_TRIES) {
    return { success: false, message: 'Too many attempts. Please wait fifteen minutes, or sign in with a code instead.' };
  }

  var stored = pwStored_(email);
  var emp    = getEmployeeByEmail(email);
  // The same answer whether the email is unknown, has no password yet, or the
  // password is wrong, so this cannot be used to find out who is registered.
  function refuse() {
    cache.put(tkey, String(tries + 1), PW_WINDOW_S);
    return { success: false, message: 'Email or password is incorrect. If this is your first time, ask for a code instead.' };
  }
  if (!stored || !emp) return refuse();

  var parts = stored.split('$');
  if (parts.length !== 2 || pwHash_(parts[0], password) !== parts[1]) return refuse();

  cache.remove(tkey);
  return sessionFor_(emp);
}

// The session half of verifyOTP, so a password sign-in and a code sign-in hand
// the browser exactly the same thing and nothing downstream can tell them apart.
function sessionFor_(emp) {
  var token = Utilities.getUuid();
  CacheService.getScriptCache().put('SESSION_' + token, JSON.stringify({
    email:       emp.email,
    name:        emp.name,
    district:    emp.district,
    districts:   emp.districts || [emp.district],
    block:       emp.block,
    designation: emp.designation,
    role:        emp.role,
    zone:        emp.zone || '',
    loginTime:   new Date().toISOString()
  }), 3600);
  return {
    success:     true,
    token:       token,
    role:        emp.role,
    name:        emp.name,
    district:    emp.district,
    districts:   emp.districts || [emp.district],
    block:       emp.block,
    designation: emp.designation,
    zone:        emp.zone || '',
    email:       emp.email
  };
}

// Editor helper: who has set one, and clearing one for someone who is stuck.
function PW_status() {
  var all = PropertiesService.getScriptProperties().getProperties(), n = 0, who = [];
  for (var k in all) { if (k.indexOf('PW_') === 0) { n++; who.push(k.slice(3)); } }
  Logger.log(n + ' people have a password set' + String.fromCharCode(10) + who.sort().join(String.fromCharCode(10)));
  return n;
}
function PW_clear(email) {
  if (!email) { Logger.log('Pass an email.'); return 0; }
  PropertiesService.getScriptProperties().deleteProperty(pwKey_(email));
  Logger.log('Password cleared for ' + email + '. They can set a new one after a code.');
  return 1;
}

function sendOTP(email) {
  email = email.trim().toLowerCase();

  // Only allow office domain
  var domain = email.split('@')[1] || '';
  if (domain !== ALLOWED_DOMAIN) {
    return { success: false, message: 'Only @' + ALLOWED_DOMAIN + ' email addresses are allowed.' };
  }

  var employee = getEmployeeByEmail(email);
  if (!employee) {
    return { success: false, message: 'Your email is not registered in the system. Please contact Admin.' };
  }

  var otp = Math.floor(100000 + Math.random() * 900000).toString();
  CacheService.getScriptCache().put('OTP_' + email, otp, OTP_EXPIRY_SEC);

  try {
    MailApp.sendEmail({
      to: email,
      name: APP_SHORT + ' ' + STATE_NAME,
      subject: APP_SHORT + ' (' + STATE_NAME + ') - Login OTP',
      body: 'Dear ' + employee.name + ',\n\n' +
            'Your OTP for ' + APP_SHORT + ', ' + STATE_NAME + ' (' + SITE_HOST + ') is: ' + otp + '\n\n' +
            'This OTP is valid for 10 minutes. Do not share it with anyone.\n\n' +
            'Educate Girls ' + APP_SHORT + ' – ' + APP_NAME + ', ' + STATE_NAME
    });
    return { success: true, message: 'OTP sent to: ' + email, name: employee.name };
  } catch (err) {
    return { success: false, message: 'Failed to send OTP: ' + err.message };
  }
}

// ------------------------------------------------------------
//  OTP - VERIFY
// ------------------------------------------------------------
function verifyOTP(email, otp) {
  email = email.trim().toLowerCase();
  otp   = otp.trim();

  var cache     = CacheService.getScriptCache();
  var storedOTP = cache.get('OTP_' + email);

  // The same code, offered again within a few minutes, gets the same answer.
  // The front door is slow enough that a verify can reach the script, spend the
  // code and hand back a session that never arrives, leaving someone holding a
  // code the server has already used and being told it is invalid. This is not
  // a second login, it is the same one answered again.
  var againKey = 'OTPOK_' + email + '_' + otp;
  var again    = cache.get(againKey);
  if (again) { try { return JSON.parse(again); } catch (ae) {} }

  if (!storedOTP) {
    return { success: false, message: 'OTP has expired. Please request a new OTP.' };
  }
  if (storedOTP !== otp) {
    return { success: false, message: 'Invalid OTP. Please try again.' };
  }

  cache.remove('OTP_' + email);

  var emp = getEmployeeByEmail(email);
  if (!emp) {
    return { success: false, message: 'Employee record not found.' };
  }

  // Create session token
  var token = Utilities.getUuid();
  var session = JSON.stringify({
    email:       emp.email,
    name:        emp.name,
    district:    emp.district,
    districts:   emp.districts || [emp.district],   // all districts under this user's charge
    block:       emp.block,
    designation: emp.designation,
    role:        emp.role,
    zone:        emp.zone || '',
    loginTime:   new Date().toISOString()
  });
  cache.put('SESSION_' + token, session, 3600); // 1 hour

  var out = {
    success:     true,
    token:       token,
    role:        emp.role,
    name:        emp.name,
    district:    emp.district,
    districts:   emp.districts || [emp.district],   // client uses this to show the district switcher
    block:       emp.block,
    designation: emp.designation,
    zone:        emp.zone || '',
    email:       emp.email
  };
  // Held briefly, so a reply lost on the way back can be asked for again.
  try { cache.put(againKey, JSON.stringify(out), 300); } catch (pe) {}
  return out;
}

// ------------------------------------------------------------
//  SESSION - GET
// ------------------------------------------------------------
function getSession(token) {
  var data = CacheService.getScriptCache().get('SESSION_' + token);
  if (!data) return null;
  return JSON.parse(data);
}

// ------------------------------------------------------------
//  ACTIVE DISTRICT RESOLVER
//  Given a session and a client-requested district, return the
//  district to actually operate on. Prevents a user from querying
//  a district they have no charge over.
//   • State role  → any district (whole-state visibility, unchanged)
//   • Other roles → the requested district only if it is in the
//     user's authorized list (primary + additional charge);
//     otherwise falls back to their primary district.
// ------------------------------------------------------------
function resolveActiveDistrict_(session, requested) {
  var req  = (requested || '').toString().trim();
  // State-level-only districts (e.g. LUCKNOW): ANY role may file a meeting here.
  if (req && STATE_EXTRA_DISTRICTS.some(function(d){ return d.toLowerCase() === req.toLowerCase(); })) return req;
  var role = (session && session.role || '').toString();
  if (role === 'State') return req || (session && session.district) || '';
  if (role === 'Zone') {
    // Zone leads may file a meeting under any district within their zone
    if (req && districtToZone_(req) === findZoneKey_(session && session.zone)) return req;
    return (session && session.district) || '';
  }

  var allowed = (session && session.districts && session.districts.length)
                  ? session.districts
                  : [session && session.district];
  if (req) {
    for (var i = 0; i < allowed.length; i++) {
      if (normDist_(allowed[i]) === normDist_(req)) {
        return allowed[i];   // authorized → honour the request
      }
    }
  }
  return (session && session.district) || '';   // default to primary
}

// ------------------------------------------------------------
//  PLAN DISTRICTS - districts a State/Zone user may file a meeting
//  under. State → all districts; Zone → districts in their zone.
// ------------------------------------------------------------
function getPlanDistricts(role, zone, ownDistricts) {
  role = (role || '').toString().trim();
  var base;
  if (role === 'Zone') {
    // The admin districts in this lead's zone (from the fixed mapping)
    var zkey = findZoneKey_(zone);
    base = zkey ? ZONE_DISTRICTS[zkey].slice() : [];
  } else if (role === 'State') {
    // Every district of Rajasthan (12 Oct 2026), not only those with staff
    base = Object.keys(RJ_DISTRICT_BLOCKS);
    for (var z in ZONE_DISTRICTS) base = base.concat(ZONE_DISTRICTS[z]);
  } else {
    // District / Field → their own (primary + any charge) district(s)
    base = (ownDistricts || []).slice();
  }
  // Everyone also gets the state-level-only districts (e.g. LUCKNOW)
  base = base.concat(STATE_EXTRA_DISTRICTS);
  // De-dup (case-insensitive) + sort, each under its official name
  var seen = {}, out = [];
  base.forEach(function(d){
    var k = officialDistrict_(d);
    if (k && !seen[k.toUpperCase()]) { seen[k.toUpperCase()] = 1; out.push(k); }
  });
  return out.sort();
}

// ------------------------------------------------------------
//  ACCESS CHECK - re-verify employee still active in sheet
//  Returns emp object if active, null if removed/not found
// ------------------------------------------------------------
function checkAccess(email) {
  return getEmployeeByEmail(email.trim().toLowerCase());
}

