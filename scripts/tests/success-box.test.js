// The green success box (27 Dec 2026). A saved plan and a held meeting share one
// box, and each has its own part of it, with a ticket of the meeting and its stamp
// since the look of 2027. Before that, saving a held meeting wiped
// the plan's part: every plan saved after it, until the page was refreshed, was
// announced as "Meeting Conducted Successfully!" without its Manage Meeting and
// New Meeting buttons, and a held meeting was headed "Meeting Plan Saved!".
// The REAL box and the REAL functions out of docs/dashboard.html, on a page just
// big enough to tell what the officer would see. Same fault and fix as UP 7421ae4.
//   node scripts/tests/success-box.test.js
const fs = require('fs');
const page = fs.readFileSync('docs/dashboard.html', 'utf8').replace(/\r\n/g, '\n');
function between(from, to) {
  const a = page.indexOf(from), b = page.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error('not found in docs/dashboard.html: ' + (a < 0 ? from : to));
  return page.slice(a, b);
}

// ── a small page: elements with children, an id, classes and style.display ──
function el(tag, attrs) {
  const e = { tag, attrs, kids: [], style: { display: /display:\s*none/.test(attrs.style || '') ? 'none' : '' } };
  Object.defineProperty(e, 'innerHTML',   { set: (h) => { e.kids = parse(h).kids; } });
  Object.defineProperty(e, 'textContent', { set: (t) => { e.kids = t === '' ? [] : [String(t)]; } });
  return e;
}
function parse(html) {
  const root = el('', {}), open = [root];
  (html.replace(/<!--[\s\S]*?-->/g, '').match(/<[^>]+>|[^<]+/g) || []).forEach((bit) => {
    const top = open[open.length - 1];
    if (bit[0] !== '<') { top.kids.push(bit.replace(/&nbsp;/g, ' ').replace(/&middot;/g, '·')); return; }
    if (bit[1] === '/') { if (top.tag !== bit.slice(2, -1)) throw new Error('unexpected ' + bit + ' in the box'); open.pop(); return; }
    const attrs = {};
    bit.replace(/([\w-]+)="([^"]*)"/g, (m, k, val) => { attrs[k] = val; });
    const e = el(/^<(\w+)/.exec(bit)[1], attrs);
    top.kids.push(e); if (!/\/>$/.test(bit)) open.push(e);
  });
  if (open.length !== 1) throw new Error('a <' + open.pop().tag + '> in the box is not closed');
  return root;
}
const root = parse(between('<div id="success-overlay"', '<!-- Toast -->'));
const all = (n) => (typeof n === 'string' ? [] : [n].concat(...n.kids.map(all)));
const fits = (e, sel) => (sel[0] === '#' ? e.attrs.id === sel.slice(1) : (' ' + e.attrs.class + ' ').includes(' ' + sel.slice(1) + ' '));
const document = {
  getElementById: (id) => all(root).find((e) => e.attrs.id === id) || null,
  querySelector: (s) => s.split(' ').reduce((from, part) => from && all(from).slice(1).find((e) => fits(e, part)), root) || null
};

// What the officer sees in the box: its words in order, what can be tapped, and
// the word on the stamp (the rest of the stamp is decoration, as for a screen reader).
function look() {
  const text = [], taps = [], stamp = [];
  (function walk(n) {
    if (typeof n === 'string') { const t = n.replace(/\s+/g, ' ').trim(); if (t) text.push(t); return; }
    if (n.style.display === 'none') return;
    if (n.attrs['aria-hidden']) { all(n).filter((e) => e.attrs.class === 'stamp-word').forEach((e) => stamp.push(e.kids[0])); return; }
    if (n.attrs.onclick) taps.push(n.attrs.onclick);
    n.kids.forEach(walk);
  })(document.getElementById('success-modal'));
  return { text, taps, stamp: stamp.join(), open: text.length > 0 };
}

const went = [];
// What is written in the plan form when it is saved, and a meeting out of Manage.
const FORM = { adhikariPost: 'Other', otherPost: 'Tehsildar', meetingPurpose: 'Enrollment', meetingDate: '2026-12-30', adhikariName: 'Kamla "Devi" <Gurjar>', 'plan-district': 'BARAN' };
const HELD = { meetingId: 'MTG-0', type: 'Field Visit', date: '26 Dec 2026', meetingTime: '3:00 PM', adhikariName: 'Vinod Joshi', adhikariPost: 'Sarpanch', district: 'PALI', purpose: 'Learning' };
const box = new Function('document', 'resetForm', 'showView', 'v', 'getPickerTime', 'confetti', 'STATE_NAME', 'APP_SHORT',
  'var selectedMeetingType = "One-on-One", selectedDuration = "1 hr", ACTIVE_DISTRICT = "BARAN";\n' +
  between('  function esc(', '\n') + '\n' + between('  var _MON_NAMES', '\n') + '\n' + between('  var _MON ', '\n') + '\n' + between('  function toTs(', '\n  }\n') + '\n  }\n' +
  between('  var _WEEKDAYS', '  // ── Header: the greeting') + between('  // ── The ticket ─', '  // Called wherever the form is filled') +
  between('  function showConductSuccess(', '  // ── Postpone ─') +
  between('  // ── Success Modal ─', '  // ── Toast ─') +
  'return { held: function(id, fu, m, day, time) { showConductSuccess(id, fu, heldTicket(m, day, time)); }, plan: showSuccessModal, close: closeSuccessModal,' +
  ' tap: function(c) { eval(c); }, justSaved: function(j) { _justSaved = j; } };'
)(document, () => went.push('empty form'), (view) => went.push(view), (id) => FORM[id] || '', () => '11:00 AM', () => went.push('confetti'), 'Rajasthan', 'GEMS');

let fails = 0;
const ok = (label, cond, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + label + (cond ? '' : '   ' + JSON.stringify(extra))); if (!cond) fails++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const RECORD_NOW = 'It has already happened: record it now', FOLLOW_UP = 'Follow-up Meeting Scheduled';
const has = (seen, words) => words.filter((w) => !seen.text.includes(w));

ok('the box is closed when the page opens', !look().open, look());

// The first plan of the day: how the box should look after every plan.
box.plan('MTG-1');
const plan = look();
ok('a plan: heading, where to find it, and the stamp PLANNED', plan.text[0] === 'The meeting is planned' && plan.text[1] === 'You will find it in Manage Meetings' && plan.stamp === 'PLANNED', plan);
ok('...its ticket: number, type, day, time, who, post, district, purpose',
   has(plan, ['MTG-1', 'One-on-One', '30', 'Dec', 'Wed', '11:00 AM ·', '1 hr', 'Tehsildar', 'BARAN', 'Enrollment']).length === 0, plan.text);
ok('...a name with quotes and < in it stays a name', plan.text.includes('Kamla &quot;Devi&quot; &lt;Gurjar>'), plan.text);
ok('...with Manage Meeting and New Meeting', plan.taps.includes('goToManageFromSuccess()') && plan.taps.includes('newMeetingFromSuccess()'), plan.taps);
ok('...and not a word about a held meeting', !/conducted|held/i.test(plan.text.join('|')), plan.text);
box.close();
ok('Close closes it', !look().open, look());

box.held('', null, HELD, '2026-12-27', '4:30 PM');
const held = look();
ok('a held meeting: its own heading, stamp and paper bits', held.text[0] === 'Well done, meeting held' && held.text[1] === 'It is now in My Meetings' && held.stamp === 'CONDUCTED' && went.join() === 'confetti', held);
ok('...its ticket has the day and time it was held', has(held, ['MTG-0', 'Field Visit', '27', 'Sun', '4:30 PM', 'Vinod Joshi', 'Sarpanch', 'PALI', 'Learning']).length === 0, held.text);
ok('...and nothing of the plan before it', !/Plan|MTG-1|Kamla|Tehsildar|Manage Meetings/i.test(held.text.join('|')), held.text);
ok('...with nothing but Close to tap', same(held.taps, ['closeSuccessModal()']), held.taps);
box.close();

// The fault: a plan saved after a held meeting, the page not refreshed.
box.plan('MTG-2');
const after = look();
ok('a plan saved after a held meeting looks like any other plan', same(after.text, plan.text.map((t) => t.replace('MTG-1', 'MTG-2'))) && after.stamp === 'PLANNED', after);
ok('...and has its buttons', same(after.taps, plan.taps), after.taps);
['goToManageFromSuccess()', 'newMeetingFromSuccess()'].forEach((c) => {
  box.plan('MTG-2'); went.length = 0; box.tap(c);
  ok('...' + c + ' closes the box and goes there', !look().open && same(went, c[0] === 'g' ? ['manage'] : ['empty form', 'create']), went);
});

// Planned after it had happened: the box also offers to record it at once.
box.justSaved({ id: 'MTG-3' });
box.plan('MTG-3');
ok('a plan whose time has passed: "record it now" is there, after a held meeting too', look().text.includes(RECORD_NOW) && look().taps.includes('conductFromSuccess()'), look());
box.close(); box.justSaved(null);
box.plan('MTG-4');
ok('...and gone again for the next plan', !look().text.includes(RECORD_NOW), look().text);
box.close();

box.held('MTG-5', { date: '2027-01-08', time: '11:00 AM' }, HELD, '2026-12-27', '4:30 PM');
const fu = look();
ok('a held meeting with a follow-up names it', fu.text[0] === held.text[0] && has(fu, [FOLLOW_UP, 'Meeting ID: MTG-5', 'Date: 8 Jan 2027, 11:00 AM']).length === 0, fu.text);
box.close(); box.held('', null, HELD, '2026-12-26', '');
ok('...and the next held meeting does not repeat it', !look().text.join('|').match(/Follow-up|MTG-5/), look().text);
ok('no time given: the planned time, when it was held on the planned day', look().text.includes('3:00 PM'), look().text);
box.close(); box.held('', null, HELD, '2026-12-27', '');
ok('...and no time at all when it was held on another day', !look().text.includes('3:00 PM'), look().text);

// Hindi: the page's own dictionary has to know every line of the box, or it
// stays English in Hindi mode.
const hiText = new Function(between('  var HI = {', '  var LANG_KEY') + 'return hiText;')();
ok('Hindi headings', [plan.text[0], held.text[0]].every((t) => /[\u0900-\u097F]/.test(hiText(t) || '')), [hiText(plan.text[0]), hiText(held.text[0])]);
const data = ['MTG-1', 'MTG-0', 'Enrollment', 'Learning', 'Tehsildar', 'Sarpanch', 'Vinod Joshi', 'BARAN', 'PALI', '11:00 AM ·', '4:30 PM'];   // written as they are
const english = plan.text.concat(held.text, fu.text, RECORD_NOW).filter((t) => /[A-Za-z]/.test(t) && !/^Kamla/.test(t) && data.indexOf(t) < 0 && !hiText(t));
ok('every other line of the box has its Hindi too', english.length === 0, english);

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks pass');
process.exit(fails ? 1 : 0);
