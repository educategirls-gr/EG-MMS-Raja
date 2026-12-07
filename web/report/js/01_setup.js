  var GAS_URL = 'https://script.google.com/macros/s/AKfycbxtYbZLg3IKvrlxRGY9An_L9qB6qi2NiVuuGdjFsxcsR65tPIffYeXvAWxqklgMwJG4/exec';
  var PORTAL_VIEW = 'overview'; /* BUILD:VIEW */
  var EG = '#8B1212';
  // A meeting with no district is a state level one, met by the state team.
  // Showing an empty cell just looks like missing data.
  // ── District filter that can hold several districts at once ───────────
  // A single select could say one district or every district and nothing in
  // between, so comparing three neighbouring districts meant reading three
  // pages one after another. These are tap-on tap-off chips behind a summary
  // button: a native multiple select is close to unusable on a phone, and a
  // phone is where most of this team reads reports. Picking nothing still
  // means every district, so anyone who never opens it sees what they always
  // saw.
  var _dsPick = {};

  function dsGet(id) {
    var p = _dsPick[id] || {}, out = [];
    for (var k in p) { if (p[k]) out.push(k); }
    return out;
  }
  // The one place that decides whether a meeting is in scope. pick may be a
  // single district, a list of them, or nothing at all, which means all.
  function distMiss(pick, d) {
    if (!pick || !pick.length) return false;
    d = String(d == null ? '' : d).trim();
    if (typeof pick === 'string') return d !== pick;
    return pick.indexOf(d) < 0;
  }
  function dsOne(id)   { var p = dsGet(id); return p.length === 1 ? p[0] : ''; }
  function dsLabel(id) {
    var p = dsGet(id);
    return p.length === 0 ? (SCOPED ? MY_SCOPE : 'All Districts') : (p.length === 1 ? p[0] : p.length + ' districts');
  }
  function dsRender(id, values, onChange) {
    var box = document.getElementById(id);
    if (!box) return;
    if (!_dsPick[id]) _dsPick[id] = {};
    box._dsValues = values || [];
    box._dsChange = onChange;
    dsPaint(id);
  }
  function dsPaint(id) {
    var box = document.getElementById(id);
    if (!box) return;
    var vals = box._dsValues || [], picks = dsGet(id), open = !!box._dsOpen;
    var chips = vals.map(function(v) {
      return '<button type="button" class="ds-chip' + (picks.indexOf(v) >= 0 ? ' on' : '') +
             '" data-v="' + esc(v) + '">' + esc(v) + '</button>';
    }).join('');
    box.innerHTML =
      '<button type="button" class="ds-sum">' + esc(dsLabel(id)) +
        '<span class="ds-caret">' + (open ? '&#9650;' : '&#9660;') + '</span></button>' +
      (open ? '<div class="ds-panel">' + chips +
        '<div class="ds-actions">' +
          '<button type="button" class="ds-act" data-act="clear">Clear</button>' +
          '<button type="button" class="ds-act" data-act="all">Select all</button>' +
        '</div></div>' : '');
    box.querySelector('.ds-sum').onclick = function() { box._dsOpen = !open; dsPaint(id); };
    if (!open) return;
    Array.prototype.forEach.call(box.querySelectorAll('.ds-chip'), function(b) {
      b.onclick = function() {
        var v = b.getAttribute('data-v');
        _dsPick[id][v] = !_dsPick[id][v];
        dsPaint(id);
        if (box._dsChange) box._dsChange();
      };
    });
    Array.prototype.forEach.call(box.querySelectorAll('.ds-act'), function(b) {
      b.onclick = function() {
        _dsPick[id] = {};
        if (b.getAttribute('data-act') === 'all') {
          (box._dsValues || []).forEach(function(v) { _dsPick[id][v] = true; });
        }
        dsPaint(id);
        if (box._dsChange) box._dsChange();
      };
    });
  }

  function distLabel(d) {
    var t = String(d == null ? '' : d).trim();
    if (!t) return 'State';
    return t.toLowerCase().replace(/(^|[\s\-])([a-z])/g, function(_, pre, ch) { return pre + ch.toUpperCase(); });
  }
  function esc(s) { return s == null ? '' : String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

  // Robust JSON fetch - GAS occasionally returns an HTML error page; retry once, then fail gracefully.
  function fetchJSON(url, onOk, onErr, _tries) {
    _tries = _tries || 0;
    fetch(url).then(function(r){ return r.text(); }).then(function(txt){
      var data;
      try { data = JSON.parse(txt); }
      catch(e) {
        if (_tries < 2) { setTimeout(function(){ fetchJSON(url, onOk, onErr, _tries + 1); }, 900); return; }
        (onErr || function(){})(new Error('Server busy - please tap Refresh in a moment.')); return;
      }
      onOk(data);
    }).catch(function(e){
      if (_tries < 2) { setTimeout(function(){ fetchJSON(url, onOk, onErr, _tries + 1); }, 900); return; }
      (onErr || function(){})(e);
    });
  }

