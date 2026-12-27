// The look since 2027 (web/shared/look.css): icons are drawn by css, so a name
// spelt wrong shows nothing at all and no error. This checks, on the three built
// pages, that every icon and every id used is there, and that no emoji came back
// (they look different on every phone, which is why they went).
//   node scripts/tests/look.test.js
const fs = require('fs');
const read = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const look = read('web/shared/look.css');
let fails = 0;
const ok = (label, cond, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + label + (cond ? '' : '   ' + JSON.stringify(extra))); if (!cond) fails++; };
const once = (a) => [...new Set(a)];

const drawn = once([...look.matchAll(/--i-([a-z]+):url/g)].map((m) => m[1]));
const classes = once([...look.matchAll(/\.i-([a-z]+)\s*\{/g)].map((m) => m[1]));
ok('look.css: every icon drawn has its class, and the other way round', drawn.length > 40 && drawn.slice().sort().join() === classes.slice().sort().join(),
   drawn.filter((n) => !classes.includes(n)).concat(classes.filter((n) => !drawn.includes(n))));

['index', 'dashboard', 'report'].forEach((name) => {
  const page = read('docs/' + name + '.html');
  // Version 1.26 hid the bar of the side menu, and its last lines could not be reached on a short screen
  ok(name + ': no scroll bar is hidden', !/scrollbar-width:\s*none|::-webkit-scrollbar\s*\{[^}]*(display:\s*none|width:\s*0)/.test(page));
  const body = page.slice(page.indexOf('</style>'));   // the markup and the scripts, without the styles
  const code = body.replace(/^\s*\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '');
  const used = once([...code.matchAll(/(?:["' ])i-([a-z]+)(?=["' ])/g)].map((m) => m[1]));
  ok(name + ': every icon it names is drawn (' + used.length + ')', used.length > 3 && used.every((n) => drawn.includes(n)), used.filter((n) => !drawn.includes(n)));
  // the one that stays: the key on a phone's own keyboard, in a sentence about it
  const emoji = code.split('\n').filter((l) => /\p{Extended_Pictographic}/u.test(l.replace(/(keyboard inside|कीबोर्ड का 🎤)|🎤(?= on your phone)/g, ''))).map((l) => l.trim().slice(0, 90));
  ok(name + ': no emoji on the page', emoji.length === 0, emoji);
  const ids = once([...code.matchAll(/getElementById\('([\w-]+)'\)/g)].map((m) => m[1])).filter((id) => !new RegExp('id="' + id + '"|\\.id = \'' + id + '\'').test(code));
  ok(name + ': every id its scripts ask for is on the page', ids.every((id) => ['scene', 'dusk'].includes(id)), ids);
  ok(name + ': boxes to type in are 16px on a phone, or an iPhone zooms the page', /@media \(max-width: 900px\) \{[^@]*?select, textarea, \.ds-sum \{ min-height: 50px; font-size: 16px; \}/.test(page));
});

console.log('\n' + (fails ? fails + ' FAILED' : 'all checks pass'));
process.exit(fails ? 1 : 0);
