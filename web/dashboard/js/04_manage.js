  // ── Manage Meetings ──────────────────────────────────────────
  // The in-page cache dies on every page load, and going to Analytics and back
  // is a full load, so the list was fetched from scratch each time. Keep the
  // last list for this tab and draw it at once, then refresh behind it, so the
  // meetings are on screen while the request is still in flight.
  var _MANAGE_KEY = 'eg_manage_list';
  function readStoredManage() {
    try { return JSON.parse(sessionStorage.getItem(_MANAGE_KEY) || 'null'); } catch (e) { return null; }
  }
  function writeStoredManage(list) {
    try { sessionStorage.setItem(_MANAGE_KEY, JSON.stringify(list)); } catch (e) {}
  }

  function loadManageMeetings(force, then) {
    var now = Date.now();
    if (!force && _manageCache.data && (now - _manageCache.ts) < _CACHE_TTL) {
      renderManageMeetings(_manageCache.data);
      return;
    }
    var stored = force ? null : readStoredManage();
    if (stored && stored.length) {
      renderManageMeetings(stored);           // instant, and possibly a little stale
    } else {
      document.getElementById('manage-content').innerHTML = waitBox();
    }
    gasFetch('getMyMeetings', { email: SESSION.email }, function(list) {
      _manageCache = { data: list, ts: Date.now() };
      writeStoredManage(list);
      renderManageMeetings(list);
      if (typeof then === 'function') then();
    }, function(e) {
      console.error('getMyMeetings failed:', e);
      if (stored && stored.length) return;    // already showing something usable
      document.getElementById('manage-content').innerHTML =
        failBox('Failed to load meetings. Please refresh and try again.', e && e.message);
    });
  }

  // Still to be held: planned, postponed or a follow-up. The same rule for the
  // list below and for the numbers in the header.
  function openMeetings(list) {
    return (list || []).filter(function(m) {
      var ok = !m.status || m.status === 'Planned' || m.status === 'Postponed' || m.status === 'Follow-up';
      if (!ok) console.log('Filtered out:', m.meetingId, 'status:', m.status);
      // Being saved in the background right now: out of the list, so it
      // cannot be opened and sent a second time. See saveInBackground.
      if (ok && typeof _savingMids === 'object' && _savingMids[m.meetingId]) return false;
      return ok;
    });
  }

  var _manageMeetings = [];
  function renderManageMeetings(list) {
    console.log('getMyMeetings raw response:', JSON.stringify(list));
    var allForUser = list || [];
    _manageMeetings = openMeetings(allForUser);
    _manageMeetings.reverse();
    // Meetings whose date has passed but which were never closed out sit in this
    // list looking exactly like upcoming ones, so nobody notices them. Put them
    // in their own group at the top. The array is reordered to match, because
    // openActionModal and openPrepModal address meetings by row index.
    var _todayTs = todayTs();
    var _overdue = [], _upcoming = [];
    _manageMeetings.forEach(function(m){
      var ts = toTs(m.date);
      (ts && ts < _todayTs ? _overdue : _upcoming).push(m);
    });
    _overdue.sort(function(a,b){ return toTs(a.date) - toTs(b.date); });   // oldest first
    _upcoming.sort(function(a,b){ return toTs(a.date) - toTs(b.date); });  // soonest first
    _manageMeetings = _overdue.concat(_upcoming);
    console.log('Manage meetings after filter:', _manageMeetings.length, 'of', allForUser.length, '| overdue:', _overdue.length);
    paintHello();
    if (_manageMeetings.length === 0) {
      document.getElementById('manage-content').innerHTML =
        '<div class="empty-state"><div class="empty-ic"><span class="ic i-calok"></span></div>' +
        '<div class="empty-title">No Upcoming Meetings</div><p>Click below to plan a new meeting</p>' +
        '<button type="button" class="key solid i-plus" onclick="showView(\'create\')">Plan a Meeting</button></div>';
      return;
    }
    function group(text, n, how) { return '<div class="grp ' + how + '"><b>' + n + '</b><span>' + text + '</span></div>'; }
    var html = _overdue.length ? group('Past their date, please update', _overdue.length, 'late') : '';
    _manageMeetings.forEach(function(m, idx) {
      if (idx === _overdue.length) html += group('Upcoming', _upcoming.length, '');
      var how = idx < _overdue.length ? 'late' : (toTs(m.date) === _todayTs ? 'today' : '');
      // Planned goes without saying here, so only the other two are named.
      html += '<div class="mcard ' + how + '">' + dateTile(m.date, how) +
        '<div class="mcard-body">' +
          '<div class="when"><span>' + esc(relDate(m.date)) + '</span>' + (m.meetingTime ? ' &middot; ' + esc(m.meetingTime) : '') + '</div>' +
          '<div class="who">' + esc(m.adhikariName) + '</div><div class="post">' + esc(m.adhikariPost) + '</div>' + mbCell(m) +
          '<div class="tags">' + tag(m.district) + tag(m.purpose) + (m.status && m.status !== 'Planned' ? statusTag(m.status) : '') + '</div>' +
          (m.docUrl ? '<a class="doc-link" href="' + esc(m.docUrl) + '" target="_blank"><span class="ic i-clip"></span><span>Documents</span></a>' : '') +
        '</div>' +
        '<div class="mcard-acts"><button type="button" class="key btn-prep i-bulb" data-idx="' + idx + '">Prep</button>' +
          '<button type="button" class="key solid btn-action i-go" data-idx="' + idx + '">Action</button></div></div>';
    });
    var mc = document.getElementById('manage-content');
    mc.innerHTML = html;
    ensureMyMonth();
    // Once only. It used to be added on every redraw, so one tap opened the
    // same form once per redraw.
    if (!mc.dataset.clickBound) {
      mc.dataset.clickBound = '1';
      mc.addEventListener('click', function(e) {
        var prep = e.target.closest('.btn-prep');
        if (prep) { openPrepModal(parseInt(prep.dataset.idx)); return; }
        var btn = e.target.closest('.btn-action');
        if (btn) openActionModal(parseInt(btn.dataset.idx));
      });
    }
  }

  // ── Meeting Prep Brief ───────────────────────────────────────
  // Runs only when the officer taps Prep, so nothing else gets slower.
  function closePrepModal() {
    var el = document.getElementById('prep-modal');
    if (el) el.style.display = 'none';
  }
  function prepList(title, icon, items, how) {
    if (!items || !items.length) return '';
    return '<div class="prep-part ' + how + '"><h4><span class="ic i-' + icon + '"></span><span>' + title + '</span></h4><ul>' +
      items.map(function(t){ return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>';
  }
  function openPrepModal(idx) {
    var m = _manageMeetings[idx];
    if (!m) return;
    var el = document.getElementById('prep-modal');
    if (!el) {
      el = document.createElement('div');
      el.id = 'prep-modal';
      el.className = 'modal-sheet';
      el.addEventListener('click', function(ev){ if (ev.target === el) closePrepModal(); });
      document.body.appendChild(el);
    }
    function shell(inner) {
      return '<div class="modal-box"><div class="modal-header"><div><div class="modal-title">Meeting Prep</div>' +
          '<div class="modal-sub">' + esc(m.adhikariName) + (m.adhikariPost ? ' · ' + esc(m.adhikariPost) : '') + '</div></div>' +
          '<button type="button" class="modal-close" onclick="closePrepModal()" title="Close"><span class="ic i-x"></span></button></div>' +
        '<div class="modal-body">' + inner + '</div>' +
        '<div class="modal-foot"><button type="button" class="key" onclick="closePrepModal()">Close</button></div></div>';
    }
    el.innerHTML = shell(waitBox('Reading past meetings...'));
    el.style.display = 'flex';

    gasFetch('getMeetingPrep', { meetingId: m.meetingId }, function(res) {
      if (!res || !res.success) {
        el.innerHTML = shell(failBox((res && res.message) || 'Could not load the prep brief.'));
        return;
      }
      var body = '';
      if (res.firstMeeting) {
        body = '<div class="prep-sum">This is the first meeting with this official in your district. No past records found.</div>';
      } else {
        var b = res.brief;
        if (b && b.summary) body += '<div class="prep-sum">' + esc(b.summary) + '</div>';
        if (b) {
          body += prepList('Already done',  'ok',    b.done,          'ok');
          body += prepList('Still pending', 'clock', b.pending,       'wait');
          body += prepList('Worth raising', 'chat',  b.talkingPoints, 'talk');
        }
        var c = res.counts || {};
        body += '<div class="prep-past"><small>Past meetings: ' +
            (c.withPerson || 0) + ' with this person, ' + (c.withPost || 0) + ' with this post</small>' +
          (res.history || []).map(function(h){
            return '<div>' + esc(h.date) + ' · ' + esc(h.purpose || '-') + (h.by ? ' (' + esc(h.by) + ')' : '') + '</div>';
          }).join('') + '</div>';
      }
      el.innerHTML = shell(body);
    }, function() {
      el.innerHTML = shell(failBox('No response from the server. Please try again.'));
    });
  }

  // ── Action Modal ─────────────────────────────────────────────
  var MODAL_IDX = -1;
  function openActionModal(idx) {
    MODAL_IDX = idx;
    var m = _manageMeetings[idx];
    document.getElementById('modal-mtg-title').textContent = m.adhikariName;
    document.getElementById('modal-mtg-sub').textContent   = 'Date: ' + m.date + (m.meetingTime ? '  ' + m.meetingTime : '') + ' | ' + m.meetingId;
    setModalPhase('options');
    // Today by default, because most meetings are filed the day they happen,
    // but editable: plenty are filed a day or two later and the record should
    // carry the day the meeting actually took place. Never a future date.
    var today = dayStr();
    var _cd = document.getElementById('c-date');
    _cd.value    = today;
    _cd.readOnly = false;
    _cd.max      = today;
    document.getElementById('ct-h').value  = '';
    document.getElementById('ct-m').value  = '';
    document.getElementById('ct-ap').value = '';
    document.getElementById('c-kp-what').value = '';
    document.getElementById('c-kp-said').value = '';
    document.getElementById('c-kp-next').value = '';
    var _oc = document.getElementById('c-outcome'); if (_oc) _oc.value = '';
    var _oco = document.getElementById('c-outcome-other'); if (_oco) _oco.value = '';
    var _mm = document.getElementById('c-make-mom'); if (_mm) _mm.checked = false;
    var _kph = document.getElementById('c-kp-hint');
    if (_kph) { _kph.style.display = 'none'; _kph.dataset.warned = ''; }
    restoreConductDraft(m.meetingId);
    onOutcomeChange(true);
    onMomToggle();
    vnReset();
    paintAllCharNotes();
    initPhotoBoxes();
    document.getElementById('c-fu-toggle').checked        = false;
    document.getElementById('c-fu-section').style.display = 'none';
    document.getElementById('c-fu-date').value = '';
    document.getElementById('cft-h').value  = '';
    document.getElementById('cft-m').value  = '';
    document.getElementById('cft-ap').value = '';
    var mp = _manageMeetings[idx];
    var mpTs = toTs(mp.date);
    if (mpTs) {
      var minD = new Date(mpTs); minD.setDate(minD.getDate() + 1);
      document.getElementById('p-newdate').min = dayStr(minD);
    }
    document.getElementById('p-newdate').value = '';
    document.getElementById('p-reason').value  = '';
    document.getElementById('x-reason').value  = '';
    document.getElementById('action-overlay').style.display = '';
    document.getElementById('action-modal').style.display   = '';
  }
  function closeActionModal() {
    if (typeof vnReset === 'function') vnReset();   // let go of the microphone
    document.getElementById('action-overlay').style.display = 'none';
    document.getElementById('action-modal').style.display   = 'none';
    MODAL_IDX = -1;
  }
  function setModalPhase(phase) {
    ['options','conduct','postpone','cancel'].forEach(function(p) {
      document.getElementById('mphase-' + p).style.display = 'none';
    });
    document.getElementById('mphase-' + phase).style.display = '';
    ['conduct-alert','postpone-alert','cancel-alert'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.className = 'alert alert-error';
    });
  }
  function showModalAlert(phase, msg) {
    var el = document.getElementById(phase + '-alert');
    el.textContent = msg; el.className = 'alert alert-error show';
  }
  // A message from an earlier try must not sit beside a save that is now going
  // through: "please enter a reason" next to a spinning Save, with the reason
  // right there in the box, read as if something were wrong.
  function clearModalAlert(phase) {
    var el = document.getElementById(phase + '-alert');
    if (el) el.className = 'alert alert-error';
  }

  // Photo boxes
  function emptyBoxHTML(n) {
    return '<div class="pbox-label"><span class="ic i-cam"></span>Photo ' + n + '</div>';
  }
  function initPhotoBoxes() {
    var grid = document.getElementById('photo-grid');
    if (!grid) return;
    grid.innerHTML = '';
    for (var n = 1; n <= 5; n++) {
      (function(idx) {
        var box = document.createElement('div');
        box.id = 'pbox-' + idx;
        box.className = 'photo-box';
        box.innerHTML = emptyBoxHTML(idx);
        box.addEventListener('click', function() { document.getElementById('ph-inp-' + idx).click(); });
        grid.appendChild(box);
        document.getElementById('ph-inp-' + idx).value = '';
      })(n);
    }
  }
  function onPhotoSelect(n, input) {
    if (!input.files || !input.files[0]) return;
    var file = input.files[0];
    var box  = document.getElementById('pbox-' + n);
    var reader = new FileReader();
    reader.onload = function(e) {
      box.className = 'photo-box filled';
      box.innerHTML = '<img src="' + e.target.result + '" alt="Photo ' + n + '">' +
        '<button class="pbox-del" type="button" title="Remove"><span class="ic i-x"></span></button>';
      box.querySelector('.pbox-del').addEventListener('click', function(ev) {
        ev.stopPropagation(); clearPhotoBox(n);
      });
    };
    reader.readAsDataURL(file);
  }
  function clearPhotoBox(n) {
    document.getElementById('ph-inp-' + n).value = '';
    var box = document.getElementById('pbox-' + n);
    box.className = 'photo-box';
    box.innerHTML = emptyBoxHTML(n);
  }
  function toggleFollowUp(cb) {
    var sec = document.getElementById('c-fu-section');
    sec.style.display = cb.checked ? '' : 'none';
    if (cb.checked) {
      var tom = new Date(); tom.setDate(tom.getDate() + 1);
      document.getElementById('c-fu-date').min   = dayStr(tom);
      document.getElementById('c-fu-date').value = dayStr(tom);
    }
  }

