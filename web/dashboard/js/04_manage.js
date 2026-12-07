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
      document.getElementById('manage-content').innerHTML =
        '<div class="empty-state"><div class="empty-icon">⏳</div><p>Loading...</p></div>';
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
        '<div class="empty-state"><p style="color:#DC2626;">Failed to load meetings. Please refresh and try again.<br><small>' + (e ? e.message : '') + '</small></p></div>';
    });
  }

  var _manageMeetings = [];
  function renderManageMeetings(list) {
    console.log('getMyMeetings raw response:', JSON.stringify(list));
    var allForUser = list || [];
    _manageMeetings = allForUser.filter(function(m) {
      var ok = !m.status || m.status === 'Planned' || m.status === 'Postponed' || m.status === 'Follow-up';
      if (!ok) console.log('Filtered out:', m.meetingId, 'status:', m.status);
      // Being saved in the background right now: out of the list, so it
      // cannot be opened and sent a second time. See saveInBackground.
      if (ok && typeof _savingMids === 'object' && _savingMids[m.meetingId]) return false;
      return ok;
    });
    _manageMeetings.reverse();
    // Meetings whose date has passed but which were never closed out sit in this
    // list looking exactly like upcoming ones, so nobody notices them. Put them
    // in their own group at the top. The array is reordered to match, because
    // openActionModal and openPrepModal address meetings by row index.
    var _todayTs = new Date(); _todayTs.setHours(0,0,0,0); _todayTs = _todayTs.getTime();
    var _overdue = [], _upcoming = [];
    _manageMeetings.forEach(function(m){
      var ts = toTs(m.date);
      (ts && ts < _todayTs ? _overdue : _upcoming).push(m);
    });
    _overdue.sort(function(a,b){ return toTs(a.date) - toTs(b.date); });   // oldest first
    _upcoming.sort(function(a,b){ return toTs(a.date) - toTs(b.date); });  // soonest first
    _manageMeetings = _overdue.concat(_upcoming);
    console.log('Manage meetings after filter:', _manageMeetings.length, 'of', allForUser.length, '| overdue:', _overdue.length);
    if (_manageMeetings.length === 0) {
      document.getElementById('manage-content').innerHTML =
        '<div class="empty-state"><div class="empty-icon">📋</div><div style="font-size:15px;font-weight:700;color:#374151;margin-bottom:6px;">No Upcoming Meetings</div><div style="font-size:13px;color:#9CA3AF;margin-bottom:16px;">Click below to plan a new meeting</div><button onclick="showView(\'create\')" style="padding:10px 22px;background:#7B1010;color:#fff;border:none;border-radius:8px;font-size:13px;font-weight:600;cursor:pointer;">+ Plan a Meeting</button></div>';
      return;
    }
    var html = '<div class="meetings-table-wrap"><table class="meetings-table"><thead><tr>' +
      '<th>Date</th><th>Time</th><th>Stakeholder</th><th>Purpose</th><th>Status</th><th>Action</th>' +
      '</tr></thead><tbody>';
    function sectionRow(text, color, bg) {
      return '<tr><td colspan="6" style="background:' + bg + ';color:' + color +
             ';font-size:12px;font-weight:700;padding:8px 12px;border-top:1px solid #e5e7eb;">' + text + '</td></tr>';
    }
    if (_overdue.length) {
      html += sectionRow('&#9888;&nbsp; Action needed (' + _overdue.length + ') &nbsp;<span style="font-weight:400;">these meetings are past their date, please update them</span>', '#991B1B', '#FEF2F2');
    }
    _manageMeetings.forEach(function(m, idx) {
      if (_overdue.length && idx === _overdue.length) {
        html += sectionRow('Upcoming (' + _upcoming.length + ')', '#374151', '#F9FAFB');
      }
      var isOverdue = idx < _overdue.length;
      var bc = m.status === 'Completed'  ? 'badge-completed' :
               m.status === 'Postponed'  ? 'badge-postponed' :
               m.status === 'Cancelled'  ? 'badge-cancelled' :
               m.status === 'Follow-up'  ? 'badge-followup'  : 'badge-planned';
      var showAction = (!m.status || m.status === 'Planned' || m.status === 'Postponed' || m.status === 'Follow-up');
      html += '<tr' + (isOverdue ? ' style="background:#FFFBFB;"' : '') + '>' +
        '<td><strong' + (isOverdue ? ' style="color:#991B1B;"' : '') + '>' + esc(relDate(m.date)) + '</strong><br><small style="color:#9CA3AF;font-size:10px">' + esc(m.date) + '</small></td>' +
        '<td style="white-space:nowrap;font-size:12px">' + esc(m.meetingTime) + '</td>' +
        '<td><strong style="font-size:13px">' + esc(m.adhikariName) + '</strong><br><small style="color:#6B7280">' + esc(m.adhikariPost) + '</small>' + mbCell(m) + '</td>' +
        '<td style="max-width:140px;font-size:12px">' + esc(m.purpose) +
          (m.docUrl ? '<br><a href="' + esc(m.docUrl) + '" target="_blank" style="font-size:11px;color:#0F766E;font-weight:600;text-decoration:none;">📎 Documents</a>' : '') +
        '</td>' +
        '<td><span class="badge ' + bc + '">' + esc(m.status || 'Planned') + '</span></td>' +
        '<td>' + (showAction
          ? '<button class="btn-prep" data-idx="' + idx + '" style="padding:6px 10px;background:#fff;color:#7B1010;border:1px solid #7B1010;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;margin-right:6px;white-space:nowrap;">📋 Prep</button>' +
            '<button class="btn-action" data-idx="' + idx + '">⚡ Action</button>'
          : '<span style="color:#9CA3AF;font-size:12px">Done</span>') +
        '</td></tr>';
    });
    html += '</tbody></table></div>';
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
  function prepList(title, icon, items, color) {
    if (!items || !items.length) return '';
    return '<div style="margin-bottom:14px;">' +
      '<div style="font-size:12px;font-weight:700;color:' + color + ';margin-bottom:6px;">' + icon + ' ' + title + '</div>' +
      '<ul style="margin:0;padding-left:18px;color:#374151;font-size:13px;line-height:1.6;">' +
      items.map(function(t){ return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>';
  }
  function openPrepModal(idx) {
    var m = _manageMeetings[idx];
    if (!m) return;
    var el = document.getElementById('prep-modal');
    if (!el) {
      el = document.createElement('div');
      el.id = 'prep-modal';
      el.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;align-items:center;justify-content:center;padding:16px;';
      el.addEventListener('click', function(ev){ if (ev.target === el) closePrepModal(); });
      document.body.appendChild(el);
    }
    function shell(inner) {
      return '<div style="background:#fff;border-radius:12px;max-width:520px;width:100%;max-height:86vh;overflow:auto;box-shadow:0 12px 40px rgba(0,0,0,.25);">' +
        '<div style="padding:14px 18px;background:#7B1010;color:#fff;border-radius:12px 12px 0 0;">' +
          '<div style="font-size:15px;font-weight:700;">📋 Meeting Prep</div>' +
          '<div style="font-size:12px;opacity:.9;margin-top:2px;">' + esc(m.adhikariName) + (m.adhikariPost ? ' · ' + esc(m.adhikariPost) : '') + '</div>' +
        '</div>' +
        '<div style="padding:18px;">' + inner + '</div>' +
        '<div style="padding:12px 18px;border-top:1px solid #eee;text-align:right;">' +
          '<button onclick="closePrepModal()" style="padding:8px 18px;background:#374151;color:#fff;border:none;border-radius:8px;font-size:13px;font-weight:600;cursor:pointer;">Close</button>' +
        '</div></div>';
    }
    el.innerHTML = shell('<div style="text-align:center;padding:24px 0;color:#6B7280;font-size:13px;">Reading past meetings...</div>');
    el.style.display = 'flex';

    gasFetch('getMeetingPrep', { meetingId: m.meetingId }, function(res) {
      if (!res || !res.success) {
        el.innerHTML = shell('<div style="color:#991B1B;font-size:13px;">' + esc((res && res.message) || 'Could not load the prep brief.') + '</div>');
        return;
      }
      var body = '';
      if (res.firstMeeting) {
        body = '<div style="font-size:13px;color:#374151;line-height:1.6;">This is the first meeting with this official in your district. No past records found.</div>';
      } else {
        var b = res.brief;
        if (b && b.summary) {
          body += '<div style="background:#FEF7F0;border-left:3px solid #7B1010;padding:10px 12px;border-radius:0 6px 6px 0;font-size:13px;color:#374151;line-height:1.6;margin-bottom:14px;">' + esc(b.summary) + '</div>';
        }
        if (b) {
          body += prepList('Already done',  '✅', b.done,          '#166534');
          body += prepList('Still pending', '⏳', b.pending,       '#9a5b0e');
          body += prepList('Worth raising',  '💬', b.talkingPoints, '#1D4ED8');
        }
        var c = res.counts || {};
        body += '<div style="border-top:1px solid #eee;margin-top:6px;padding-top:10px;">' +
          '<div style="font-size:11px;color:#9CA3AF;margin-bottom:6px;">Past meetings: ' +
            (c.withPerson || 0) + ' with this person, ' + (c.withPost || 0) + ' with this post</div>' +
          (res.history || []).map(function(h){
            return '<div style="font-size:12px;color:#6B7280;padding:3px 0;">' + esc(h.date) + ' · ' + esc(h.purpose || '-') +
                   (h.by ? ' <span style="color:#9CA3AF;">(' + esc(h.by) + ')</span>' : '') + '</div>';
          }).join('') + '</div>';
      }
      el.innerHTML = shell(body);
    }, function() {
      el.innerHTML = shell('<div style="color:#991B1B;font-size:13px;">No response from the server. Please try again.</div>');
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
    return '<div class="pbox-label"><div class="pbox-icon">📷</div>' +
      '<div class="pbox-num">Photo ' + n +
      (n <= 2 ? '<span style="color:#DC2626;"> *</span>' : '') + '</div></div>';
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
        '<button class="pbox-del" type="button">✕</button>';
      box.querySelector('.pbox-del').addEventListener('click', function(ev) {
        ev.stopPropagation(); clearPhotoBox(n);
      });
    };
    reader.readAsDataURL(file);
  }
  function clearPhotoBox(n) {
    document.getElementById('ph-inp-' + n).value = '';
    var box = document.getElementById('pbox-' + n);
    box.className = 'photo-box' + (n <= 2 ? ' pbox-req' : '');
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

