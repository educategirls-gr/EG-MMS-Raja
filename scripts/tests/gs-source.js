// The server code, read the way Apps Script runs it, for every test.
//
// It used to be one file, Code.gs. It can also be split into numbered files
// (01_Config.gs, 02_Cache.gs, ...), see scripts/split-code.js. Apps Script
// keeps one shared global scope and runs the files one after another in the
// order clasp pushes them: by name (localeCompare), Setup.gs last. run() does
// the same, one file at a time, so a test sees exactly what Apps Script sees.
// Setup.gs is left out, as it always was in these tests.
//
//   const gs = require('./gs-source');
//   const src = gs.source();   // all the server code as one text, for text checks
//   gs.run(ctx);               // load it into a vm context
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');

function files() {
  if (fs.existsSync(path.join(ROOT, 'Code.gs'))) return ['Code.gs'];
  const split = fs.readdirSync(ROOT).filter(f => /^\d{2}_[A-Za-z]+\.gs$/.test(f)).sort((a, b) => a.localeCompare(b));
  if (!split.length) throw new Error('No server code found: neither Code.gs nor NN_Name.gs files in ' + ROOT);
  return split;
}
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
function source() { return files().map(read).join(''); }
function run(ctx) { files().forEach(f => vm.runInContext(read(f), ctx, { filename: f })); }

module.exports = { files, source, run };
