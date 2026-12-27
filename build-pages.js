// Builds the website pages from their single sources. Run after ANY edit to
// anything in web/:
//   node build-pages.js
//
// 1. docs/index.html (sign in) from web/index/, docs/dashboard.html from
//    web/dashboard/ and docs/report.html from web/report/ (page.html, style.css,
//    js/*.js, and what they share from web/shared/). Edit web/, never these
//    pages in docs/: see scripts/page-build.js.
// 2. districtreports.html, teamperformance.html, stakeholders.html from
//    docs/report.html.
const fs = require('fs');
const pageBuild = require('./scripts/page-build');

['index', 'dashboard', 'report'].forEach(function(name) {
  const r = pageBuild.build(name);
  console.log('✅ Built docs/' + name + '.html  (from web/' + name + ', ' + r.files.length + ' files)');
});

const SRC = 'docs/report.html';
const src = fs.readFileSync(SRC, 'utf8');
const pages = {
  'docs/districtreports.html': 'reports',
  'docs/teamperformance.html': 'perf',
  'docs/stakeholders.html':    'rel'
};
Object.keys(pages).forEach(function(out) {
  const view = pages[out];
  const content = src.replace(
    /var PORTAL_VIEW = '[^']*'; \/\* BUILD:VIEW \*\//,
    "var PORTAL_VIEW = '" + view + "'; /* BUILD:VIEW */"
  );
  if (content.indexOf("var PORTAL_VIEW = '" + view + "'") === -1) {
    console.error('❌ PORTAL_VIEW marker not found, aborting for ' + out);
    process.exit(1);
  }
  fs.writeFileSync(out, content);
  console.log('✅ Generated ' + out + '  (view=' + view + ')');
});
