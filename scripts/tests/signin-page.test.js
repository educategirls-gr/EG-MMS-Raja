// The sign-in page (27 Dec 2026, with the look of 2027). The page may change its
// face, never the way in: this drives the REAL script of docs/index.html against
// the REAL ids and buttons of its HTML, with a made-up server, through every road
// an officer can take. A button renamed or an id lost shows here, not at a login.
//   node scripts/tests/signin-page.test.js
const fs = require('fs'), vm = require('vm');
const page = fs.readFileSync('docs/index.html', 'utf8').replace(/\r\n/g, '\n');
const scripts = [...page.matchAll(/^<script>\n([\s\S]*?)^<\/script>/gm)].map((m) => m[1]);
const body = page.slice(page.indexOf('<body>'), page.indexOf('\n<script>', page.indexOf('<body>')));

let fails = 0;
const ok = (label, cond, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + label + (cond ? '' : '   ' + JSON.stringify(extra))); if (!cond) fails++; };

// ── a page just big enough: the elements with an id, and their onclick and oninput ──
const DOC = { email: 'demo@educategirls.ngo' };
function open(saved, now) {
  const els = {}, w = { sent: [], timers: [], went: '', store: Object.assign({}, saved) };
  [...body.matchAll(/<(\w+)([^>]*\sid="([\w-]+)"[^>]*)>/g)].forEach((m) => {
    const attr = (n) => (new RegExp('\\s' + n + '="([^"]*)"').exec(m[2]) || [])[1];
    els[m[3]] = { id: m[3], tag: m[1], onclick: attr('onclick'), oninput: attr('oninput'), onkeydown: attr('onkeydown'), className: attr('class') || '', innerHTML: m[3], textContent: '',
                  value: '', disabled: false, dataset: {}, style: { display: /display:\s*none/.test(attr('style') || '') ? 'none' : '' }, focus() { w.focus = m[3]; } };
  });
  const storage = { getItem: (k) => (k in w.store ? w.store[k] : null), setItem: (k, v) => { w.store[k] = v; }, removeItem: (k) => { delete w.store[k]; } };
  const missing = [];
  const ctx = { console, document: { getElementById: (id) => { if (!els[id]) missing.push(id); return els[id] || null; }, querySelectorAll: () => [] },
    localStorage: storage, sessionStorage: { setItem() {}, getItem: () => null }, encodeURIComponent, parseInt, JSON, String, Math,
    Date: { now: () => now || 1000 }, AbortController: undefined, setInterval: (f) => { w.tick = f; return 1; }, clearInterval() {},
    setTimeout: (f, ms) => { w.timers.push({ f, ms }); return w.timers.length; }, clearTimeout: (n) => { if (w.timers[n - 1]) w.timers[n - 1].f = null; },
    // Answers at once, so a road can be walked in one go.
    fetch: (url, o) => { w.sent.push({ url, o: o || {} }); const a = w.answer(/action=(\w+)/.exec(url)[1], w.sent.length);
      const now2 = (v) => ({ then: (yes, no) => (v === 'down' ? (no && no(), now2(null)) : now2(yes(v))) });
      return a === 'quiet' ? { then: () => ({ then() {} }) } : a === 'down' ? { then: () => now2('down') } : now2({ text: () => (typeof a === 'string' ? a : JSON.stringify(a)) }); } };
  ctx.window = ctx; ctx.location = { set href(v) { w.went = v; }, get href() { return ''; } };
  vm.createContext(ctx); vm.runInContext(scripts[0], ctx);
  w.els = els; w.missing = missing; w.run = (code, el, event) => { ctx.event = event; ctx.__el = el; vm.runInContext('(function(){' + code + '}).call(__el)', ctx); };
  w.press = (id) => { const e = els[id]; if (!e.disabled) w.run(e.onclick, e); };
  w.type = (id, text) => { els[id].value = text; if (els[id].oninput) w.run(els[id].oninput, els[id]); };
  w.enter = (id) => w.run(els[id].onkeydown, els[id], { key: 'Enter' });
  w.step = () => ['email', 'otp', 'setpw'].filter((s) => els['step-' + s].style.display !== 'none').join();
  w.says = (s) => (/show/.test(els['alert-' + s].className) ? els['alert-' + s].textContent : '');
  w.late = () => { w.timers.filter((t) => t.f && t.ms < 5000).forEach((t) => { const f = t.f; t.f = null; f(); }); };
  return w;
}

ok('the page has two scripts: the sign in, and apart from it the drawing', scripts.length === 2 && /function doPasswordLogin/.test(scripts[0]) && !/sceneSvg|duskSvg/.test(scripts[0]) && /duskSvg/.test(scripts[1]), scripts.length);
const asked = [...new Set([...scripts[0].matchAll(/getElementById\('([\w-]+)'\)/g)].map((m) => m[1]))].concat(['alert-email', 'alert-otp', 'alert-setpw']);
ok('every id the script asks for is on the page', asked.every((id) => body.includes('id="' + id + '"')), asked.filter((id) => !body.includes('id="' + id + '"')));
const calls = [...body.matchAll(/\son\w+="([^"]*)"/g)].map((m) => m[1]).join(';').match(/\w+(?=\()/g).filter((n) => ['getElementById', 'focus', 'if'].indexOf(n) < 0);
const unknown = calls.filter((n) => !scripts[0].includes('function ' + n + '('));
ok('every button calls something the script has', calls.length > 8 && !unknown.length, unknown);
ok('the ways in all have their button', ['doPasswordLogin()', 'sendOTP()', 'iHaveACode()', 'goBack()', 'resendOTP()', 'verifyOTP()', 'doSetPassword()', 'goToApp()'].every((c) => body.includes('onclick="' + c + '"')));
ok('a password box is a password box, for the browser to fill in', /id="pw-input" type="password"[^>]*autocomplete="current-password"/.test(body) && /id="otp-input" type="tel"[^>]*maxlength="6"[\s\S]*?autocomplete="one-time-code"/.test(body));

// ── with a password ──
let w = open();
ok('opens on the sign in, with no complaint', w.step() === 'email' && !w.says('email') && !w.went, w.step());
w.press('btn-pw-login'); ok('nothing typed: asks for the email, sends nothing', /enter your email/.test(w.says('email')) && !w.sent.length, w.says('email'));
w.type('email-input', DOC.email); w.press('btn-pw-login'); ok('no password: asks for it', /enter your password/.test(w.says('email')) && !w.sent.length, w.says('email'));
w.type('pw-input', 'a secret'); w.answer = () => ({ success: false, message: 'No match.' }); w.press('btn-pw-login');
ok('a wrong password: the reason is shown, and the button works again', w.says('email') === 'No match.' && !w.els['btn-pw-login'].disabled && !w.went, [w.says('email'), w.went]);
ok('...and the password went in the body, never in the address', w.sent[0].o.method === 'POST' && /a secret/.test(w.sent[0].o.body) && !/secret/.test(w.sent[0].url), w.sent[0]);
w.answer = () => 'quiet'; w.press('btn-pw-login');
ok('while it waits the button says so and cannot be pressed twice', w.els['btn-pw-login'].disabled && /Please wait/.test(w.els['btn-pw-login'].innerHTML), w.els['btn-pw-login'].innerHTML);
w = open(); w.type('email-input', DOC.email); w.type('pw-input', 'x'); w.answer = () => ({ success: true, token: 'T 1' }); w.enter('pw-input');
ok('the right password, with Enter: on to the app with the token', w.went === 'dashboard.html?token=T%201' && w.store.eg_grm_token === 'T 1', w.went);
w = open(); w.type('email-input', DOC.email); w.type('pw-input', 'x'); w.answer = (a, n) => (n === 1 ? '<html>not found</html>' : { success: true, token: 'T' }); w.press('btn-pw-login'); w.late();
ok('an error page instead of an answer is tried once more', w.sent.length === 2 && /token=T/.test(w.went), w.sent.length);

// ── with a code ──
w = open(); w.type('email-input', DOC.email); w.answer = (a) => (a === 'sendOTP' ? { success: true } : { success: false, message: 'Wrong code.' }); w.press('lnk-getcode');
ok('Get a code: on to the code, which says where it went', w.step() === 'otp' && w.els['otp-sent-msg'].textContent.includes(DOC.email) && w.focus === 'otp-input', w.step());
w.type('otp-input', '12a4'); ok('only digits are kept, and four are not enough to send', w.els['otp-input'].value === '124' && w.sent.length === 1, w.els['otp-input'].value);
w.type('otp-input', '123456'); ok('the sixth digit sends it by itself; a wrong code says so', w.sent.length === 2 && w.says('otp') === 'Wrong code.' && !w.els['btn-verify'].disabled, w.says('otp'));
for (let i = 0; i < 600; i++) w.tick();
ok('after ten minutes the code can be sent again', w.els['timer-label'].style.display === 'none' && w.els['resend-link'].style.display === 'inline', w.els['resend-link'].style);
w.press('resend-link'); ok('...and is, with the clock running anew', /sendOTP/.test(w.sent[2].url) && w.els['resend-link'].style.display === 'none' && w.els['otp-input'].value === '', w.sent.length);
w.run(/<button[^>]*onclick="goBack\(\)"/.test(body) ? 'goBack()' : ''); ok('Back goes back', w.step() === 'email' && !w.says('otp'), w.step());
w.press('lnk-getcode'); w.answer = (a) => (a === 'verifyOTP' ? { success: true, token: 'C' } : { success: false, message: 'Choose another.' }); w.type('otp-input', '654321');
ok('the right code: signed in, and asked for a password', w.step() === 'setpw' && w.store.eg_grm_token === 'C' && !w.went, [w.step(), w.went]);
w.type('newpw-input', 'short'); w.type('newpw2-input', 'short'); w.press('btn-setpw'); ok('a short password is not sent', /8 characters/.test(w.says('setpw')), w.says('setpw'));
w.type('newpw-input', 'long enough'); w.press('btn-setpw'); ok('two that differ are not sent', /do not match/.test(w.says('setpw')), w.says('setpw'));
w.type('newpw2-input', 'long enough'); w.press('btn-setpw'); ok('one the server refuses: its reason', w.says('setpw') === 'Choose another.' && !w.went, w.says('setpw'));
w.answer = () => 'down'; w.press('btn-setpw'); w.late(); w.late();
ok('no server: a way on without one', w.els['setpw-escape'].style.display === '' && !w.els['btn-setpw'].disabled, w.els['setpw-escape'].style);
w.run('goToApp()'); ok('...which goes to the app', w.went === 'dashboard.html?token=C', w.went);
w.went = ''; w.answer = () => ({ success: true }); w.enter('newpw2-input'); ok('a good one is saved, and on to the app', /^dashboard/.test(w.went), w.went);

// ── the server that does not answer: the code may be in the inbox all the same ──
w = open(); w.type('email-input', DOC.email); w.answer = () => 'quiet'; w.press('lnk-getcode');
ok('while a code is being sent the button says so', /Sending a code/.test(w.els['lnk-getcode'].innerHTML) && w.els['lnk-getcode'].style.pointerEvents === 'none', w.els['lnk-getcode'].innerHTML);
ok('...and "the code did arrive" stays hidden until it is needed', w.els['have-code-row'].style.display === 'none');
w.els['have-code-row'].style.display = ''; w.run('iHaveACode()'); ok('...from there straight to the code', w.step() === 'otp' && w.els['have-code-row'].style.display === 'none', w.step());

// ── signed in earlier on this phone ──
const H = 3600e3, was = { eg_grm_token: 'OLD', eg_grm_saved_at: String(1000 * H) };
ok('signed in less than 12 hours ago: straight to the app', open(was, 1011 * H).went === 'dashboard.html?token=OLD');
w = open(was, 1013 * H); ok('longer ago: stays here, and forgets it', !w.went && !w.store.eg_grm_token, w.store);
ok('the script never asked for something that is not there', w.missing.length === 0, w.missing);

console.log('\n' + (fails ? fails + ' FAILED' : 'all checks pass'));
process.exit(fails ? 1 : 0);
