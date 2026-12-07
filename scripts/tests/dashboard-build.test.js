// docs/dashboard.html is built from web/dashboard/ (7 Dec 2026). This fails
// when the two do not match: docs/dashboard.html was edited by hand (the edit
// would be lost at the next build), or web/dashboard/ was edited and
// `node build-pages.js` was not run (the edit would never go live).
//   node scripts/tests/dashboard-build.test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const { assemble, DIR, OUT } = require('../dashboard-build');

let fails = 0;
const ok = (label, cond, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + label + (cond ? '' : '   ' + (extra || ''))); if (!cond) fails++; };

let built = null;
try { built = assemble(); } catch (e) { ok('web/dashboard builds', false, e.message); }
if (built) {
  // Line endings aside: git on Windows writes CRLF on checkout and LF on commit
  // (core.autocrlf), so the same page can sit on disk either way.
  const norm = (s) => s.replace(/\r\n/g, '\n');
  const html = norm(built.html), live = norm(fs.readFileSync(OUT, 'utf8'));
  let firstDiff = -1;
  if (html !== live) {
    const a = html.split('\n'), b = live.split('\n');
    for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) { firstDiff = i + 1; break; }
  }
  ok('docs/dashboard.html is exactly what web/dashboard builds (edit web/dashboard, then node build-pages.js)',
     html === live, 'first difference at line ' + firstDiff);
  ok('page.html includes the styles and all 13 script parts', built.files.length === 14, built.files.join(', '));
  built.files.filter(f => f.endsWith('.js')).forEach(function(f) {
    let err = '';
    try { new vm.Script(fs.readFileSync(path.join(DIR, f), 'utf8'), { filename: f }); } catch (e) { err = e.message; }
    ok(f + ' parses on its own', !err, err);
  });
  ok('the built page still has its two script blocks and one style block',
     (built.html.match(/^\s*<script>\s*$/gm) || []).length === 2 && (built.html.match(/^\s*<style>\s*$/gm) || []).length === 1);
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks pass');
process.exit(fails ? 1 : 0);
