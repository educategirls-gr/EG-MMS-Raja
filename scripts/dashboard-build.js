// Builds docs/dashboard.html from its source in web/dashboard/ (7 Dec 2026).
//
// The app page was one file of almost 6,000 lines. Its source is now:
//   web/dashboard/page.html    the page itself (head, HTML), with include lines
//   web/dashboard/style.css    the styles
//   web/dashboard/js/NN_*.js   the scripts, one file per part of the app
// An include line is a line holding only   <!-- @include path -->   and is
// replaced by that file, as it is. The page that goes live is still ONE file,
// with its styles and scripts inline, exactly as before: the browser sees no
// difference, nothing is cached apart, and functions are shared as they were.
//
// EDIT web/dashboard/, NEVER docs/dashboard.html, then run:  node build-pages.js
// scripts/tests/dashboard-build.test.js fails if the two do not match.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'web', 'dashboard');
const OUT = path.join(ROOT, 'docs', 'dashboard.html');
const INCLUDE = /^[ \t]*<!-- @include ([\w\/.-]+) -->[ \t]*$/;

function assemble(dir) {
  dir = dir || DIR;
  const page = fs.readFileSync(path.join(dir, 'page.html'), 'utf8');
  const used = [];
  const out = page.split(/(?<=\n)/).map(function(line) {
    const m = INCLUDE.exec(line.replace(/\r?\n$/, ''));
    if (!m) return line;
    const file = path.join(dir, m[1]);
    if (!fs.existsSync(file)) throw new Error('web/dashboard/page.html includes ' + m[1] + ', which does not exist');
    const text = fs.readFileSync(file, 'utf8');
    if (text && !text.endsWith('\n')) throw new Error(m[1] + ' must end with a line break');
    used.push(m[1].replace(/\\/g, '/'));
    return text;
  }).join('');
  // A file in js/ that the page does not include would silently do nothing.
  const jsDir = path.join(dir, 'js');
  if (fs.existsSync(jsDir)) {
    fs.readdirSync(jsDir).filter(f => f.endsWith('.js')).forEach(function(f) {
      if (used.indexOf('js/' + f) < 0) throw new Error('web/dashboard/js/' + f + ' is not included by page.html');
    });
  }
  return { html: out, files: used };
}

function build() {
  const r = assemble();
  fs.writeFileSync(OUT, r.html, 'utf8');
  return r;
}

module.exports = { assemble, build, DIR, OUT };
