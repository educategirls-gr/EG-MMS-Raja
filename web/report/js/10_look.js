  // ── What the four pages draw the same way (2027 look) ─────────
  // Colours, icons and keys are css: web/shared/look.css, then style.css. Tags
  // and the waiting box are in web/shared/look.js.

  // One number on a card. c: { n, l its name, note a line below, ic the icon,
  // how the colour of its tile }. at: what a tap opens (ddAttr or ddRef).
  var NUM_ALL  = { ic:'cal',   how:'n' }, NUM_HELD = { ic:'ok', how:'m' };
  var NUM_WAIT = { ic:'clock', how:'a' }, NUM_OFF  = { ic:'no', how:'r' };
  function numCard(c, at) {
    var look = c.look || c;
    return '<div class="kpi-card" ' + (at || '') + '><span class="tile ' + look.how + '"><span class="ic i-' + look.ic + '"></span></span>' +
      '<div class="kpi-num">' + c.n + '</div><div class="kpi-lbl">' + esc(c.l) + '</div>' +
      (c.note ? '<div class="kpi-note">' + esc(c.note) + '</div>' : '') + '</div>';
  }

  // A table. A heading that starts with > stands over a column of numbers.
  // Cells take a class: c-i the row's number, c-n a number, c-b in bold, c-s small
  // print, c-day a date, c-id a meeting's id, c-bar a bar.
  function repTable(heads, rows) {
    return '<table class="rep-table"><thead><tr>' + heads.map(function(h) {
      return h.charAt(0) === '>' ? '<th class="c-n">' + h.slice(1) + '</th>' : '<th>' + h + '</th>';
    }).join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table>';
  }
  function cell(text, how) { return '<td' + (how ? ' class="' + how + '"' : '') + '>' + esc(text) + '</td>'; }

  function noneMsg(text) { return '<p class="none">' + esc(text) + '</p>'; }
  function goodMsg(text) { return '<p class="good"><span class="ic i-ok"></span><span>' + esc(text) + '</span></p>'; }

  // A held meeting's papers, as small keys.
  function paperKey(url, icon, text) {
    return url ? '<a class="key sm i-' + icon + '" href="' + esc(url) + '" target="_blank" rel="noopener">' + text + '</a>' : '';
  }
  function govtMoms(m) { return String(m.govtMom || '').split(/\s*,\s*/).filter(function(u) { return u; }); }
  function meetingPapers(m) {
    return paperKey(m.momUrl, 'doc', 'MoM') + paperKey(m.photoUrl, 'cam', 'Photos') + paperKey(govtMoms(m)[0], 'doc', 'Govt MoM');
  }
  // How much of the whole, as a bar. part: 0 to 1.
  function progBar(part) { return '<div class="prog"><i style="width:' + Math.round((part || 0) * 100) + '%"></i></div>'; }
