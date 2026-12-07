  // ── Ask the meetings ───────────────────────────────────────────
  // A chat window over the meetings this person may see. It only appears for
  // someone signed in to the app on this browser: the portal is public, the
  // answers are read out of the notes, and the notes have never been made
  // public. The server decides what each person may see, the same as in the
  // app, so nothing here can widen it.
  (function () {
    var STORE = 'eg_chat_v1', KEEP = 30;

    // The app's own rule: a session kept on this phone lasts twelve hours.
    function signedIn() {
      try {
        var tok  = localStorage.getItem('eg_grm_token') || sessionStorage.getItem('eg_grm_token') || '';
        var when = parseInt(localStorage.getItem('eg_grm_saved_at') || '0', 10);
        if (localStorage.getItem('eg_grm_token') && (!when || Date.now() - when >= 12 * 60 * 60 * 1000)) tok = sessionStorage.getItem('eg_grm_token') || '';
        if (!tok) return null;
        var s = JSON.parse(localStorage.getItem('eg_grm_session') || sessionStorage.getItem('eg_grm_session') || 'null') || {};
        return { token: tok, name: s.name || '', role: s.role || '' };
      } catch (e) { return null; }
    }
    var ME = signedIn();
    // State and District leads only (17 Nov 2026); the server says the same.
    if (!ME || ['State', 'District', 'Zone'].indexOf(ME.role) < 0) return;

    var $ = function (id) { return document.getElementById(id); };
    var fab = $('cb-fab'), panel = $('cb-panel'), body = $('cb-body'), input = $('cb-in'), sendBtn = $('cb-send');
    var msgs = [], busy = false, slow = false;

    // The conversation lives in sessionStorage, so it follows the person from
    // Overview to District Reports but dies with the tab, which matters on a
    // phone that gets passed around.
    try {
      var saved = JSON.parse(sessionStorage.getItem(STORE) || 'null');
      if (saved && saved.token === ME.token && Array.isArray(saved.msgs)) msgs = saved.msgs;
    } catch (e) {}
    function save() { try { sessionStorage.setItem(STORE, JSON.stringify({ token: ME.token, msgs: msgs.slice(-KEEP) })); } catch (e) {} }

    var lead = ['Is mahine kis jile me sabse kam meetings hui?', 'Which offices have not been met for over 60 days?',
                'CBEO ke saath kya waade hue hain?', 'Pichhle mahine ki meetings ka saar batao'];

    function fmt(t) {
      var lines = esc(t || '').split('\n'), out = '', list = false;
      lines.forEach(function (l) {
        // The model sometimes writes markdown headings and rules. Show a
        // heading as a bold line and drop a rule, rather than print # and ---.
        if (/^\s*[-*_]{3,}\s*$/.test(l)) { if (list) { out += '</ul>'; list = false; } return; }
        var hd = /^\s*#{1,6}\s+(.*)$/.exec(l);
        if (hd) { if (list) { out += '</ul>'; list = false; } out += '<b>' + hd[1] + '</b><br>'; return; }
        var m = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(l);
        if (m) { if (!list) { out += '<ul>'; list = true; } out += '<li>' + m[1] + '</li>'; return; }
        if (list) { out += '</ul>'; list = false; }
        out += l.trim() ? l + '<br>' : '';
      });
      if (list) out += '</ul>';
      return out.replace(/<br>$/, '')
                .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
                .replace(/(^|[^*\w])\*(?!\s)([^*<]+?)\*(?!\*)/g, '$1<i>$2</i>')
                .replace(/\[(MTG-\d{8}-\d{6})\]/g, '<span class="cb-id">$1</span>');
    }
    function bubble(m) {
      if (m.who === 'me')  return '<div class="cb-msg me">' + esc(m.text) + '</div>';
      if (m.who === 'err') return '<div class="cb-msg err">' + esc(m.text) + '</div>';
      var src = (m.sources || []).map(function (x) {
        return '<span class="cb-chip" title="' + esc(x.id) + '">' + esc(x.date) + ' · ' + esc(x.district) +
               (x.met ? ' · ' + esc(x.met) : '') + '</span>';
      }).join('');
      return '<div class="cb-msg bot">' + fmt(m.text) +
             (src ? '<div class="cb-srclab">From these meetings</div><div class="cb-src">' + src + '</div>' : '') + '</div>';
    }
    function render() {
      var h = '';
      if (!msgs.length) {
        h += '<div class="cb-msg bot">Namaste' + (ME.name ? ' ' + esc(ME.name.split(' ')[0]) : '') +
             '. Ask anything about the meetings you can see: who met whom, what was promised, which offices have gone quiet, how a district is doing.</div>';
        h += '<div class="cb-sugg">' + lead.map(function (q) {
          return '<button type="button" data-q="' + esc(q) + '">' + esc(q) + '</button>';
        }).join('') + '</div>';
      }
      msgs.forEach(function (m) { h += bubble(m); });
      if (busy) h += '<div class="cb-msg bot cb-typing"><i></i><i></i><i></i>' +
                     (slow ? ' Still reading the meetings, this can take up to a minute...' : '') + '</div>';
      body.innerHTML = h;
      body.scrollTop = body.scrollHeight;
      sendBtn.disabled = busy;
    }

    // Google sometimes answers with its own error page without running the
    // script, and sometimes delivers a POST with no body. Asking is read only,
    // so trying again is always safe.
    function post(payload, done) {
      var url = GAS_URL + '?action=askMeetings&token=' + encodeURIComponent(ME.token);
      function attempt(left) {
        fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(payload) })
          .then(function (r) { return r.text(); })
          .then(function (txt) {
            var j = null; try { j = JSON.parse(txt); } catch (e) {}
            if ((!j || j.message === 'BODY_MISSING') && left > 0) { setTimeout(function () { attempt(left - 1); }, 1200); return; }
            if (j && j.message === 'BODY_MISSING') j = { success: false, message: 'Your question did not reach the server. Please send it again.' };
            done(j || { success: false, message: 'The server did not answer properly. Please try again.' });
          })
          .catch(function () {
            if (left > 0) { setTimeout(function () { attempt(left - 1); }, 1500); return; }
            done({ success: false, message: 'No connection. Please check the internet and try again.' });
          });
      }
      attempt(2);
    }

    function send(q) {
      q = (q || '').trim();
      if (!q || busy) return;
      var history = msgs.filter(function (m) { return m.who !== 'err'; }).slice(-6)
                        .map(function (m) { return { who: m.who === 'me' ? 'me' : 'bot', text: m.text }; });
      msgs.push({ who: 'me', text: q });
      busy = true; slow = false; input.value = ''; grow(); save(); render();
      var t = setTimeout(function () { slow = true; render(); }, 12000);
      post({ question: q, history: history }, function (res) {
        clearTimeout(t); busy = false;
        if (res && res.success) msgs.push({ who: 'bot', text: res.answer || '', sources: res.sources || [] });
        else if (res && res.message === 'AUTH_REQUIRED') msgs.push({ who: 'err', text: 'Your sign-in has expired. Open the app, sign in again, then come back here.' });
        else msgs.push({ who: 'err', text: (res && res.message) || 'Something went wrong. Please try again.' });
        if (msgs.length > KEEP) msgs = msgs.slice(-KEEP);
        save(); render();
      });
    }
    function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 120) + 'px'; }

    function open()  { panel.classList.add('open'); fab.style.display = 'none'; render(); setTimeout(function () { input.focus(); }, 50); }
    function close() { panel.classList.remove('open'); fab.style.display = ''; }

    fab.style.display = '';
    fab.addEventListener('click', open);
    $('cb-x').addEventListener('click', close);
    $('cb-new').addEventListener('click', function () { if (busy) return; msgs = []; save(); render(); input.focus(); });
    sendBtn.addEventListener('click', function () { send(input.value); });
    input.addEventListener('input', grow);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input.value); }
    });
    body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-q]'); if (b) send(b.getAttribute('data-q'));
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && panel.classList.contains('open')) close(); });
  })();
