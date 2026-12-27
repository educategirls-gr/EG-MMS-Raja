  // ── Success Modal ────────────────────────────────────────────
  var _justSaved = null;   // a plan whose time has already passed, to record straight away
  function showSuccessModal(meetingId) {
    var ticket = planTicket();   // read off the form, which is emptied right after this
    ticket.id = meetingId;
    document.getElementById('success-conduct-btn').style.display = (_justSaved && _justSaved.id === meetingId) ? '' : 'none';
    showSuccessPart('plan', 'The meeting is planned', 'You will find it in Manage Meetings', ticketHtml(ticket, 'PLANNED'));
  }
  // One box serves a plan and a held meeting, each with its own part. They
  // shared one until 27 Dec 2026: after a meeting was conducted, every plan saved
  // later was announced as "Conducted", without the plan's buttons. The head and
  // the ticket are written afresh every time.
  function showSuccessPart(part, title, sub, ticket) {
    document.getElementById('success-title').textContent = title;
    document.getElementById('success-sub').textContent   = sub;
    document.getElementById('success-ticket').innerHTML  = ticket;
    document.getElementById('success-plan').style.display    = part === 'plan' ? '' : 'none';
    document.getElementById('success-conduct').style.display = part === 'conduct' ? '' : 'none';
    document.getElementById('success-overlay').style.display = '';
    document.getElementById('success-modal').style.display   = '';
  }
  function closeSuccessModal() {
    document.getElementById('success-overlay').style.display = 'none';
    document.getElementById('success-modal').style.display   = 'none';
  }
  function newMeetingFromSuccess()  { closeSuccessModal(); resetForm(); showView('create'); }
  function goToManageFromSuccess()  { closeSuccessModal(); showView('manage'); }
  // Planned after it happened: open its conduct form at once, with its own day and time.
  function conductFromSuccess() {
    var js = _justSaved;
    closeSuccessModal();
    if (!js) return;
    showView('manage');
    loadManageMeetings(true, function() {
      var idx = -1;
      _manageMeetings.forEach(function(m, i) { if (m.meetingId === js.id) idx = i; });
      if (idx < 0) { showToast('Open it from Manage Meetings in a moment, it is still on its way.'); return; }
      openActionModal(idx);
      setModalPhase('conduct');
      if (js.date <= dayStr()) document.getElementById('c-date').value = js.date;
      var tm = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(js.time || '');
      if (tm) {
        document.getElementById('ct-h').value  = String(parseInt(tm[1], 10));
        document.getElementById('ct-m').value  = tm[2];
        document.getElementById('ct-ap').value = tm[3].toUpperCase();
      }
    });
  }

  // ── Toast ────────────────────────────────────────────────────
  // One timer at a time: the timer of an earlier message used to hide a newer
  // one early, and a save's result can arrive a second after "Saving...".
  var _toastTimer = null;
  function showToast(msg, duration) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.style.display = '';
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(function() { t.style.display = 'none'; }, duration || 3500);
  }

  // ── Sidebar toggle ───────────────────────────────────────────
  function toggleSidebar() {
    document.getElementById('sidebar').classList.toggle('mob-open');
    document.getElementById('mob-overlay').classList.toggle('mob-open');
  }

  // ── Logout ───────────────────────────────────────────────────
  function logout() {
    try { sessionStorage.clear(); } catch(e) {}
    // The remembered session has to go too, or logging out would not log out.
    try {
      localStorage.removeItem('eg_grm_token');
      localStorage.removeItem('eg_grm_session');
      localStorage.removeItem('eg_grm_saved_at');
    } catch(e) {}
    window.location.href = 'index.html';
  }
  function forceLogout(msg) { alert(hiT(msg)); logout(); }
