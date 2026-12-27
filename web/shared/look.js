  // ── Small pieces every page draws the same way ────────────────
  // web/shared/look.js, for the officer app and Analytics; how they look is in
  // look.css. They take plain text and escape it themselves (esc is the page's).
  function tag(text, how) { return text ? '<span class="tag' + (how ? ' ' + how : '') + '">' + esc(text) + '</span>' : ''; }
  var _STATUS_TAG = { 'Planned':'pl', 'Follow-up':'fu', 'Conducted':'ok', 'Completed':'ok', 'Postponed':'po', 'Cancelled':'no' };
  function statusTag(status) { return tag(status, _STATUS_TAG[status]); }

  // In a list's place: while it loads, when it has nothing, when it did not come.
  function waitBox(text) { return '<div class="empty-state"><div class="camel"></div><p>' + esc(text || 'Loading...') + '</p></div>'; }
  function emptyBox(icon, text) { return '<div class="empty-state"><div class="empty-ic"><span class="ic i-' + icon + '"></span></div><p>' + esc(text) + '</p></div>'; }
  function failBox(text, detail) {
    return '<div class="empty-state bad"><div class="empty-ic"><span class="ic i-warn"></span></div><p>' + esc(text) + '</p>' + (detail ? '<small>' + esc(detail) + '</small>' : '') + '</div>';
  }
