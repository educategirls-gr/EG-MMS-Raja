// Builds the website pages from their single sources. Run after ANY edit to
// docs/report.html or to anything in web/dashboard/:
//   node build-pages.js
//
// 1. docs/dashboard.html from web/dashboard/ (page.html, style.css, js/*.js).
//    Edit web/dashboard/, never docs/dashboard.html: see scripts/dashboard-build.js.
// 2. districtreports.html, teamperformance.html, stakeholders.html from
//    docs/report.html.
const fs = require('fs');

const dash = require('./scripts/dashboard-build').build();
console.log('✅ Built docs/dashboard.html  (from web/dashboard, ' + dash.files.length + ' files)');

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
