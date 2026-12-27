// Builds the big website pages from their sources in web/ (7 Dec 2026).
//
//   web/index/      ->  docs/index.html       the sign-in page
//   web/dashboard/  ->  docs/dashboard.html   the officer app
//   web/report/     ->  docs/report.html      the analytics portal (and from it,
//                                             by build-pages.js, the other three
//                                             portal pages)
//
// Each source folder holds:
//   page.html      the page itself (head, HTML), with include lines
//   style.css      the styles
//   js/NN_*.js     the scripts, one file per part of the page
// and web/shared/ what all three use (included as ../shared/NAME):
//   look.css       colours, icons, buttons, boxes to type in, tags
//   look.js        a tag, the waiting box, the empty box
//   scene.js       the drawing: the one file that is another state's own
// An include line is a line holding only   <!-- @include path -->   and is
// replaced by that file, as it is. The page that goes live is still ONE file,
// with its styles and scripts inline, exactly as before: the browser sees no
// difference, nothing is cached apart, and functions are shared as they were.
//
// EDIT web/, NEVER the built pages in docs/, then run:  node build-pages.js
// scripts/tests/page-build.test.js fails if they do not match.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const PAGES = {
  index:     { dir: path.join(ROOT, 'web', 'index'),     out: path.join(ROOT, 'docs', 'index.html'),     scripts: 2, styles: 1 },
  dashboard: { dir: path.join(ROOT, 'web', 'dashboard'), out: path.join(ROOT, 'docs', 'dashboard.html'), scripts: 2, styles: 1 },
  report:    { dir: path.join(ROOT, 'web', 'report'),    out: path.join(ROOT, 'docs', 'report.html'),    scripts: 3, styles: 1 }
};
const INCLUDE = /^[ \t]*<!-- @include ([\w\/.-]+) -->[ \t]*$/;

function assemble(dir) {
  const page = fs.readFileSync(path.join(dir, 'page.html'), 'utf8');
  const used = [];
  const out = page.split(/(?<=\n)/).map(function(line) {
    const m = INCLUDE.exec(line.replace(/\r?\n$/, ''));
    if (!m) return line;
    const file = path.join(dir, m[1]);
    if (!fs.existsSync(file)) throw new Error(path.basename(dir) + '/page.html includes ' + m[1] + ', which does not exist');
    const text = fs.readFileSync(file, 'utf8');
    if (text && !text.endsWith('\n')) throw new Error(m[1] + ' must end with a line break');
    used.push(m[1].replace(/\\/g, '/'));
    return text;
  }).join('');
  // A file in js/ that the page does not include would silently do nothing.
  const jsDir = path.join(dir, 'js');
  if (fs.existsSync(jsDir)) {
    fs.readdirSync(jsDir).filter(f => f.endsWith('.js')).forEach(function(f) {
      if (used.indexOf('js/' + f) < 0) throw new Error(path.basename(dir) + '/js/' + f + ' is not included by page.html');
    });
  }
  return { html: out, files: used };
}

function build(name) {
  const p = PAGES[name];
  if (!p) throw new Error('no page called ' + name);
  const r = assemble(p.dir);
  fs.writeFileSync(p.out, r.html, 'utf8');
  return r;
}

module.exports = { PAGES, assemble, build };
