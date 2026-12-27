// docs/dashboard.html is built from web/dashboard/, and docs/report.html from
// web/report/ (7 Dec 2026). This fails when a built page and its source do not
// match: the page in docs/ was edited by hand (the edit would be lost at the
// next build), or web/ was edited and `node build-pages.js` was not run (the
// edit would never go live). It also checks the three portal pages made from
// docs/report.html are up to date.
//   node scripts/tests/page-build.test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const { PAGES, assemble } = require('../page-build');
const ROOT = path.join(__dirname, '..', '..');

let fails = 0;
const ok = (label, cond, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + label + (cond ? '' : '   ' + (extra || ''))); if (!cond) fails++; };
// Line endings aside: git on Windows writes CRLF on checkout and LF on commit
// (core.autocrlf), so the same page can sit on disk either way.
const norm = (s) => s.replace(/\r\n/g, '\n');
function firstDiff(x, y) {
  const a = x.split('\n'), b = y.split('\n');
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return i + 1;
  return -1;
}

// How many parts each page is cut into: look.css, look.js and scene.js from web/shared, style.css and the js files.
const PARTS = { index: 4, dashboard: 18, report: 14 };

Object.keys(PAGES).forEach(function(name) {
  const p = PAGES[name], web = 'web/' + name, doc = 'docs/' + name + '.html';
  let built = null;
  try { built = assemble(p.dir); } catch (e) { ok(web + ' builds', false, e.message); return; }
  const html = norm(built.html), live = norm(fs.readFileSync(p.out, 'utf8'));
  ok(doc + ' is exactly what ' + web + ' builds (edit ' + web + ', then node build-pages.js)',
     html === live, 'first difference at line ' + firstDiff(html, live));
  ok(name + ': page.html includes all its ' + PARTS[name] + ' parts',
     built.files.length === PARTS[name], built.files.join(', '));
  built.files.filter(f => f.endsWith('.js')).forEach(function(f) {
    let err = '';
    try { new vm.Script(fs.readFileSync(path.join(p.dir, f), 'utf8'), { filename: name + '/' + f }); } catch (e) { err = e.message; }
    ok(name + '/' + f + ' parses on its own', !err, err);
  });
  ok(name + ': the built page still has its ' + p.scripts + ' script blocks and ' + p.styles + ' style block',
     (built.html.match(/^\s*<script>\s*$/gm) || []).length === p.scripts &&
     (built.html.match(/^\s*<style>\s*$/gm) || []).length === p.styles);
});

// The three portal pages are docs/report.html with one line changed.
const report = norm(fs.readFileSync(path.join(ROOT, 'docs', 'report.html'), 'utf8'));
[['districtreports', 'reports'], ['teamperformance', 'perf'], ['stakeholders', 'rel']].forEach(function(v) {
  const want = report.replace(/var PORTAL_VIEW = '[^']*'; \/\* BUILD:VIEW \*\//, "var PORTAL_VIEW = '" + v[1] + "'; /* BUILD:VIEW */");
  const have = norm(fs.readFileSync(path.join(ROOT, 'docs', v[0] + '.html'), 'utf8'));
  ok('docs/' + v[0] + '.html is docs/report.html with view ' + v[1] + ' (node build-pages.js)',
     have === want, 'first difference at line ' + firstDiff(have, want));
});

console.log(fails ? '\n' + fails + ' FAILED' : '\nall checks pass');
process.exit(fails ? 1 : 0);
