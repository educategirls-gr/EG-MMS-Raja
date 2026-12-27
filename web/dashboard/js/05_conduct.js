  // ── Conduct ──────────────────────────────────────────────────
  // ── My Month ─────────────────────────────────────────────────
  // Leadership can see all of this in the reports and the portal. The officer
  // doing the work could see none of it. No comparison with anyone else, on
  // purpose: this is their own mirror, not a league table.
  var _OUTCOME_DONE = { Commitment:1, Information:1, Permission:1 };
  function heldThisMonth(all) {
    var now = new Date(), mk = _MON_NAMES[now.getMonth()] + ' ' + now.getFullYear();
    return (all || []).filter(function(m){
      var p = String(m.conductDate || m.date || '').trim().split(' ');
      return m.status === 'Conducted' && p.length === 3 && (p[1] + ' ' + p[2]) === mk;
    });
  }
  function renderMyMonth(all) {
    var card = document.getElementById('my-month-card');
    var box  = document.getElementById('my-month');
    if (!card || !box) return;
    var conducted = heldThisMonth(all), t0 = todayTs();
    var answered = conducted.filter(function(m){ return String(m.outcome || '').trim(); });
    var produced = answered.filter(function(m){ return _OUTCOME_DONE[String(m.outcome).trim()]; });
    var overdue  = _manageMeetings.filter(function(m){ var ts = toTs(m.date); return ts && ts < t0; }).length;

    if (!conducted.length && !overdue) { card.style.display = 'none'; return; }

    function tile(n, l, how, more) { return '<div class="mstat ' + how + '"><b>' + n + '</b><span>' + l + '</span>' + (more || '') + '</div>'; }
    // The ring: how many of the month's meetings produced something.
    var round = 2 * Math.PI * 22, ring = !conducted.length ? '' :
      '<svg class="ring" viewBox="0 0 54 54" aria-hidden="true"><circle class="t" cx="27" cy="27" r="22"/>' +
      (produced.length ? '<circle class="v" cx="27" cy="27" r="22" stroke-dasharray="' + (round * produced.length / conducted.length).toFixed(1) + ' ' + round.toFixed(1) + '"/>' : '') + '</svg>';
    var html = '<div class="mstats">' +
      tile(conducted.length, 'Meetings this month', '') +
      tile(produced.length,  'Produced something',  'm', ring) +
      (overdue ? tile(overdue, 'Past their date', 'r') : '') +
      '</div>';
    if (answered.length && produced.length < answered.length) {
      html += '<div class="hint">' +
        produced.length + ' of ' + answered.length + ' meetings you recorded an outcome for produced something concrete. A courtesy visit is a normal part of the work.</div>';
    }
    if (overdue) {
      html += '<div class="hint late">' +
        (overdue > 1 ? overdue + ' meetings are past their date' : 'One meeting is past its date') + ' below. Marking what happened keeps your record straight.</div>';
    }
    box.innerHTML = html;
    card.style.display = '';
  }
  var _MON_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function ensureMyMonth() {
    if (_mymCache.data) { renderMyMonth(_mymCache.data); return; }
    gasFetch('getAllMyMeetings', { email: SESSION.email }, function(list) {
      _mymCache = { data: list, ts: Date.now() };
      renderMyMonth(list);
      paintHello();
    }, function(){ /* the card simply stays hidden */ });
  }

  // ── Conduct draft ────────────────────────────────────────────
  // An officer fills this in standing outside an office on a phone, and the
  // Apps Script front door drops roughly a third of requests. Losing what they
  // typed means they write less the second time, or nothing at all, and we
  // never find out. So keep it as they type and put it back if the save fails.
  // Photos are deliberately not kept: five files at 3MB each would not fit in
  // browser storage, so the message says to pick them again.
  var _DRAFT_FIELDS = ['ct-h','ct-m','ct-ap','c-kp-what','c-kp-said','c-kp-next','c-outcome','c-outcome-other','c-fu-date','cft-h','cft-m','cft-ap'];
  // "Other" asks what it was, in the officer's words (12 Oct 2026).
  function onOutcomeChange(keep) {
    var other = document.getElementById('c-outcome').value === 'Other';
    var box = document.getElementById('c-outcome-other');
    if (!box) return;
    box.style.display = other ? '' : 'none';
    if (!other && !keep) box.value = '';
  }
  function draftKey(meetingId) {
    return 'eg_draft_' + ((SESSION && SESSION.email) || '') + '_' + (meetingId || '');
  }
  function saveConductDraft() {
    var m = _manageMeetings[MODAL_IDX];
    if (!m) return;
    var d = {};
    _DRAFT_FIELDS.forEach(function(id){ var el = document.getElementById(id); if (el) d[id] = el.value; });
    var fu = document.getElementById('c-fu-toggle');
    d._fu = !!(fu && fu.checked);
    var any = _DRAFT_FIELDS.some(function(id){ return (d[id] || '').toString().trim(); });
    try {
      if (any) localStorage.setItem(draftKey(m.meetingId), JSON.stringify(d));
      else localStorage.removeItem(draftKey(m.meetingId));
    } catch (e) {}
  }
  function restoreConductDraft(meetingId) {
    var d = null;
    try { d = JSON.parse(localStorage.getItem(draftKey(meetingId)) || 'null'); } catch (e) { d = null; }
    if (!d) return;
    _DRAFT_FIELDS.forEach(function(id){
      var el = document.getElementById(id);
      if (el && d[id]) el.value = d[id];
    });
    var fu = document.getElementById('c-fu-toggle');
    if (fu && d._fu) { fu.checked = true; document.getElementById('c-fu-section').style.display = ''; }
    var hint = document.getElementById('c-kp-hint');
    if (hint) {
      hint.textContent = 'Restored what you had typed earlier for this meeting. Photos need to be picked again.';
      hint.style.display = 'block';
      hint.dataset.warned = '';      // the short-note nudge can still fire later
    }
  }
  function clearConductDraft(meetingId) {
    try { localStorage.removeItem(draftKey(meetingId)); } catch (e) {}
  }
  // Bound once; the fields themselves are reused by every meeting. Bound now if
  // the document is already parsed, since this script may run after that point
  // and a listener attached too late would never save anything.
  function bindDraftFields() {
    _DRAFT_FIELDS.concat(['c-fu-toggle']).forEach(function(id) {
      var el = document.getElementById(id);
      if (!el || el.dataset.draftBound) return;
      el.dataset.draftBound = '1';
      el.addEventListener('input', saveConductDraft);
      el.addEventListener('change', saveConductDraft);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindDraftFields);
  else bindDraftFields();

  // Three small boxes instead of one blank one. They are joined into the same
  // single field the sheet already stores, with the labels kept, which also
  // gives the tagging and prep features something structured to read.
  function buildKeyPoints() {
    var what = document.getElementById('c-kp-what').value.trim();
    var said = document.getElementById('c-kp-said').value.trim();
    var next = document.getElementById('c-kp-next').value.trim();
    var parts = [];
    if (what) parts.push('Discussed: ' + what);
    if (said) parts.push('Official said: ' + said);
    if (next) parts.push('Next step: ' + next);
    return { text: parts.join('\n'), what: what, said: said, next: next };
  }

  function submitConduct() {
    var date = document.getElementById('c-date').value;
    var kpo  = buildKeyPoints();
    var kp   = kpo.text;
    if (!date) { showModalAlert('conduct', 'Please select a conduct date.'); return; }
    if (date > dayStr()) { showModalAlert('conduct', 'A meeting cannot be conducted on a future date. Please pick the day it actually happened.'); return; }
    // What the officer writes is saved as written, however short (2 Oct 2026).
    // Only a record with nothing in it at all is stopped.
    if (!kp) { showModalAlert('conduct', 'Please write what happened in the meeting.'); return; }
    var outcome = document.getElementById('c-outcome').value;
    if (!outcome) { showModalAlert('conduct', 'Please choose what came out of this meeting.'); return; }
    if (outcome === 'Other' && !v('c-outcome-other')) {
      showModalAlert('conduct', 'Please write what the outcome was.'); markFields(['c-outcome-other']); return;
    }

    var followUp = null;
    if (document.getElementById('c-fu-toggle').checked) {
      var fuDate = document.getElementById('c-fu-date').value;
      if (!fuDate) { showModalAlert('conduct', 'Please select a follow-up date.'); return; }
      followUp = { date: fuDate, time: getPickerTime('cft-h', 'cft-m', 'cft-ap') };
    }
    var allFiles = [];
    for (var n = 1; n <= 5; n++) {
      var inp = document.getElementById('ph-inp-' + n);
      if (inp && inp.files && inp.files[0]) {
        if (inp.files[0].size > 15 * 1024 * 1024) {
          showModalAlert('conduct', 'Photo ' + n + ' is unusually large. Please take it again at a normal setting.'); return;
        }
        allFiles.push(inp.files[0]);
      }
    }
    // Photos are optional now - proceed even with 0 photos
    var m   = _manageMeetings[MODAL_IDX];
    var btn = document.getElementById('conduct-submit-btn');
    clearModalAlert('conduct');
    btn.disabled = true;
    btn.textContent = allFiles.length ? 'Preparing photos...' : 'Generating MoM...';
    var momWin = openMomWindow();
    if (allFiles.length === 0) { doSendConduct(m, date, btn, kp, [], followUp, outcome, momWin); return; }
    var photos = [], shrunk = 0;
    allFiles.forEach(function(f) {
      compressPhoto(f, function(p) {
        if (p && p.data) photos.push(p);
        if (++shrunk < allFiles.length) return;
        // Nothing usable came back from any of them: say so rather than filing
        // the meeting silently without its photos.
        if (!photos.length) {
          closeMomWindow(momWin);
          btn.disabled = false; btn.textContent = momBtnLabel();
          showModalAlert('conduct', 'The photos could not be read. Please pick them again.');
          return;
        }
        doSendConduct(m, date, btn, kp, photos, followUp, outcome, momWin);
      });
    });
  }
  // ── Photos ───────────────────────────────────────────────────
  // A phone camera photo is three or four megabytes, and base64 adds a third
  // again on the wire, so five of them was twenty megabytes going up a mobile
  // connection while the officer stood outside an office watching a spinner.
  // Resized to 1600px and saved as JPEG they come to roughly a tenth of that,
  // and nothing in a meeting photo needs more than that. If anything at all
  // goes wrong the original is sent untouched, because losing the photo would
  // be far worse than sending a large one.
  var PHOTO_MAX_PX = 1600, PHOTO_QUALITY = 0.75;
  function readPhotoRaw(file, done) {
    var r = new FileReader();
    r.onload  = function(e) { done({ name: file.name, type: file.type, data: (e.target.result || '').split(',')[1] }); };
    r.onerror = function() { done(null); };
    r.readAsDataURL(file);
  }
  function compressPhoto(file, done) {
    if (!file.type || file.type.indexOf('image/') !== 0) { readPhotoRaw(file, done); return; }
    var url, img = new Image();
    try { url = URL.createObjectURL(file); } catch (e) { readPhotoRaw(file, done); return; }
    img.onload = function() {
      try {
        var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (!w || !h) { URL.revokeObjectURL(url); readPhotoRaw(file, done); return; }
        var scale = Math.min(1, PHOTO_MAX_PX / Math.max(w, h));
        var cv = document.createElement('canvas');
        cv.width  = Math.max(1, Math.round(w * scale));
        cv.height = Math.max(1, Math.round(h * scale));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        var b64 = (cv.toDataURL('image/jpeg', PHOTO_QUALITY) || '').split(',')[1];
        URL.revokeObjectURL(url);
        // Already small, or the canvas gave us something bigger: keep the original.
        if (!b64 || b64.length >= file.size) { readPhotoRaw(file, done); return; }
        done({ name: (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg', type: 'image/jpeg', data: b64 });
      } catch (e) { try { URL.revokeObjectURL(url); } catch (e2) {} readPhotoRaw(file, done); }
    };
    img.onerror = function() { try { URL.revokeObjectURL(url); } catch (e2) {} readPhotoRaw(file, done); };
    img.src = url;
  }

  // One place decides what the button says, so it can never promise a document
  // that was switched off.
  function momBtnLabel() {
    return ((document.getElementById('c-make-mom') || {}).checked)
      ? 'Save & Generate MoM' : 'Save Meeting';
  }
  function onMomToggle() {
    var b = document.getElementById('conduct-submit-btn');
    if (b && !b.disabled) b.textContent = momBtnLabel();
  }
  // The MoM opens in a tab of its own. The tab is opened on the tap itself,
  // while it still counts as the officer's own action, or the browser blocks it
  // as a pop-up; the document is loaded into it once the server has written it.
  function openMomWindow() {
    if (!(document.getElementById('c-make-mom') || {}).checked) return null;
    try {
      var w = window.open('', '_blank');
      if (w) w.document.write('<p style="font-family:Arial,sans-serif;padding:24px;color:#374151;">Generating the MoM document...</p>');
      return w || null;
    } catch (e) { return null; }
  }
  function closeMomWindow(w) { try { if (w && !w.closed) w.close(); } catch (e) {} }

  function doSendConduct(m, date, btn, kp, photos, followUp, outcome, momWin) {
    var wantMom = (document.getElementById('c-make-mom') || {}).checked;
    btn.textContent = wantMom ? 'Generating MoM...' : 'Saving...';
    var time = getPickerTime('ct-h', 'ct-m', 'ct-ap');
    gasPost('conductMeeting', {
      meetingId: m.meetingId, district: m.district || ACTIVE_DISTRICT,
      employeeName: SESSION.name, designation: SESSION.designation || SESSION.role, email: SESSION.email,
      originalDate: m.date, originalTime: m.meetingTime, duration: m.duration, meetingType: m.type,
      adhikariName: m.adhikariName, adhikariPost: m.adhikariPost,
      purpose: m.purpose, agenda: m.agenda,
      colleagueName: m.colleagueName || '', colleaguePost: m.colleaguePost || '',
      conductDate: date, conductTime: time, keyPoints: kp, photos: photos,
      outcome: outcome || '',
      outcomeOther: outcome === 'Other' ? v('c-outcome-other') : '',
      skipMom: !(document.getElementById('c-make-mom') || {}).checked,
      followUp: followUp || null
    }, function(res) {
      btn.disabled = false; btn.textContent = momBtnLabel();
      if (res.success && momWin && res.momUrl) { try { momWin.location.href = res.momUrl; } catch (e) {} }
      else closeMomWindow(momWin);
      if (res.success) {
        clearConductDraft(m.meetingId);
        invalidateFrontCache();
        closeActionModal();
        if (res.photoError) showToast('Photo upload failed: ' + res.photoError, 6000);
        showConductSuccess(res.followUpId, followUp, heldTicket(m, date, time));
        loadManageMeetings(true);
      } else if (res.message === 'IN_PROGRESS') {
        // An earlier tap is still being saved on the server: wait for that one.
        btn.disabled = true; btn.textContent = 'Checking...';
        showModalAlert('conduct', 'This meeting is still being saved. Checking in a moment...');
        setTimeout(function() { checkConductLanded(m, btn, 2); }, 8000);
      } else if (res.message === 'ALREADY_CONDUCTED') {
        // The earlier save did land, the browser just never heard back. Finish
        // the way a success finishes, so nobody is left staring at an error
        // over work that is already in the sheet.
        clearConductDraft(m.meetingId);
        invalidateFrontCache();
        closeActionModal();
        showToast('This meeting was already recorded, so it was not saved a second time.', 6000);
        loadManageMeetings(true);
      } else { showModalAlert('conduct', res.message || 'An error occurred.'); }
    }, function(e) {
      // No reply is not the same as "not saved": the server often finishes after
      // the connection has given up. On 2 Oct 2026 a conduct with a MoM was filed
      // while this said it had failed, and the list this tab kept still showed
      // the meeting as planned. So drop the kept lists and look first.
      closeMomWindow(momWin);
      invalidateFrontCache();
      saveConductDraft();
      btn.disabled = true; btn.textContent = 'Checking...';
      showModalAlert('conduct', 'No reply from the server yet. Checking whether the meeting was saved...');
      setTimeout(function() { checkConductLanded(m, btn, 2); }, 8000);
    });
  }

  // After a lost reply: is this meeting conducted now? Then finish as a save
  // finishes. Not yet: look again, then say it did not save, with what was
  // typed kept. Pressing Save again cannot file it twice (ALREADY_CONDUCTED,
  // and IN_PROGRESS while the first save is still running).
  function checkConductLanded(m, btn, triesLeft) {
    function notYet() {
      if (triesLeft > 0) { setTimeout(function() { checkConductLanded(m, btn, triesLeft - 1); }, 10000); return; }
      btn.disabled = false; btn.textContent = momBtnLabel();
      showModalAlert('conduct', 'Could not save. What you typed is safe, so try again when you have signal. If you close the app it will still be here.');
    }
    gasFetch('getMyMeetings', { email: SESSION.email }, function(list) {
      var row = (list || []).filter(function(x) { return x.meetingId === m.meetingId; })[0];
      if (!row || row.status !== 'Conducted') { notYet(); return; }
      btn.disabled = false; btn.textContent = momBtnLabel();
      clearConductDraft(m.meetingId);
      if (MODAL_IDX >= 0 && _manageMeetings[MODAL_IDX] === m) closeActionModal();
      _manageCache = { data: list, ts: Date.now() };
      writeStoredManage(list);
      renderManageMeetings(list);
      showToast('The meeting was saved; the reply was only slow. Its MoM is in My Meetings.', 8000);
    }, notYet);
  }
  // The success box for a meeting that was held: its ticket, stamped, and the
  // follow-up if one was asked for. ticket is what heldTicket() gives.
  function showConductSuccess(followUpId, followUp, ticket) {
    document.getElementById('success-conduct').innerHTML = (followUpId && followUp
      ? '<div class="ok-fu"><b><span class="ic i-cal"></span><span>Follow-up Meeting Scheduled</span></b>' +
          '<div>Meeting ID: ' + esc(followUpId) + '</div>' +
          '<div>Date: ' + esc(shortDay(followUp.date)) + (followUp.time ? ', ' + esc(followUp.time) : '') + '</div></div>'
      : '') +
      '<div class="ok-btns"><button type="button" class="key gold i-ok wide" onclick="closeSuccessModal()">Close</button></div>';
    showSuccessPart('conduct', 'Well done, meeting held', 'It is now in My Meetings', ticketHtml(ticket, 'CONDUCTED'));
    confetti();
  }

  // ── Postpone ─────────────────────────────────────────────────
  function submitPostpone() {
    var newDate = document.getElementById('p-newdate').value;
    if (!newDate) { showModalAlert('postpone', 'Please select a new date.'); return; }
    var m = _manageMeetings[MODAL_IDX];
    var origTs = toTs(m.date);
    if (origTs && new Date(newDate).getTime() <= origTs) {
      showModalAlert('postpone', 'New date must be after the original meeting date (' + m.date + ').'); return;
    }
    clearModalAlert('postpone');
    saveInBackground('postponeMeeting', {
      meetingId: m.meetingId, district: m.district || ACTIVE_DISTRICT,
      employeeName: SESSION.name, email: SESSION.email,
      adhikariName: m.adhikariName, adhikariPost: m.adhikariPost, purpose: m.purpose,
      originalDate: m.date, newDate: newDate, reason: document.getElementById('p-reason').value.trim()
    }, m, 'Meeting postponed. New date: ' + newDate);
  }

  // ── Cancel / No Conduct ──────────────────────────────────────
  function submitCancel() {
    var reason = document.getElementById('x-reason').value.trim();
    if (!reason) { showModalAlert('cancel', 'Please enter a reason.'); return; }
    var m = _manageMeetings[MODAL_IDX];
    clearModalAlert('cancel');
    saveInBackground('cancelMeeting', { meetingId: m.meetingId, reason: reason }, m, 'Meeting marked as no-conduct.');
  }

  // ── Saving in the background ─────────────────────────────────
  // Postpone and No Conduct are one line each for the script, but Google's
  // front door holds the request anywhere from a few seconds to a minute
  // (measured 27 Sep 2026: 7, 12, 14, 27 and 63 s for the same request). The
  // form used to sit open with a spinner all that while, its Back button still
  // live, and closing it and sending again recorded the same meeting as not
  // held twice (MTG-20260927-142753). So the form closes at once, the meeting
  // leaves the list while it saves, and a message says when it is done. If
  // the server says no, the meeting comes back to the list. The server also
  // writes each of these once now, so a second copy that does get through
  // changes nothing.
  var _savingMids = {};
  function saveInBackground(action, data, m, doneMsg) {
    var mid = m.meetingId, who = m.adhikariName || mid;
    _savingMids[mid] = 1;
    closeActionModal();
    if (_manageCache.data) renderManageMeetings(_manageCache.data);
    showToast('Saving in the background. You can carry on.');
    gasPost(action, data, function(res) {
      delete _savingMids[mid];
      if (res && res.success) {
        invalidateFrontCache();
        showToast(doneMsg, 6000);
        loadManageMeetings(true);
      } else if (res && res.message === 'ACCESS_REVOKED') {
        forceLogout('Your access has been revoked. Please contact Admin.');
      } else {
        if (_manageCache.data) renderManageMeetings(_manageCache.data);
        showToast('Not saved for ' + who + ': ' + ((res && res.message) || 'An error occurred.'), 9000);
      }
    }, function() {
      // The network gave out, so it may or may not have landed. Show what the
      // sheet says; doing it again is safe either way.
      delete _savingMids[mid];
      invalidateFrontCache();
      loadManageMeetings(true);
      showToast('Could not confirm the save for ' + who + '. If it is still in the list, please do it again.', 9000);
    });
  }
  // Leaving the page could cut a save off halfway, so the browser asks first.
  window.addEventListener('beforeunload', function(e) {
    for (var k in _savingMids) { e.preventDefault(); e.returnValue = ''; return ''; }
  });

  // ── Delete ───────────────────────────────────────────────────
  function deleteMeetingRow() {
    var m = _manageMeetings[MODAL_IDX];
    if (!confirm(hiT('Permanently delete meeting "' + m.meetingId + '"?'))) return;
    gasFetch('deleteMeeting', { meetingId: m.meetingId, email: SESSION.email }, function(res) {
      if (res.success) { invalidateFrontCache(); closeActionModal(); showToast('Meeting deleted successfully.'); loadManageMeetings(true); }
      else alert(hiT('Delete failed: ' + res.message));
    }, function(e) { alert(hiT('Error: ' + e.message)); });
  }

