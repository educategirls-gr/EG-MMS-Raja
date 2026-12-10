  // ── Dropdowns ────────────────────────────────────────────────
  var _blocksByDistrict = {};
  // The block a block-level official sits in. Offered per district, because
  // every district has its own blocks.
  function refreshBlockOptions() {
    var sel = document.getElementById('adhikariBlock');
    if (!sel) return;
    var row = document.getElementById('plan-district-row');
    var d = (row && row.style.display !== 'none') ? (document.getElementById('plan-district') || {}).value : '';
    if (!d) d = (typeof ACTIVE_DISTRICT !== 'undefined' && ACTIVE_DISTRICT) ? ACTIVE_DISTRICT : (SESSION.district || '');
    var keep = sel.value;
    sel.innerHTML = '<option value="">Not applicable / district level</option>';
    (_blocksByDistrict[d] || []).forEach(function(b) {
      var o = document.createElement('option'); o.value = b; o.textContent = b; sel.appendChild(o);
    });
    if (keep) sel.value = keep;
  }

  function populateDropdowns(data) {
    if (data && data.error === 'ACCESS_REVOKED') {
      forceLogout('Your access has been revoked. Please contact Admin.');
      return;
    }
    stShowNav(!!(data && data.canManageStaff), !!(data && data.canManageLists));
    _blocksByDistrict = (data && data.blocksByDistrict) || {};
    _metBefore = (data && data.metBefore) || [];
    refreshBlockOptions();
    paintMetLine();
    var pdSel = document.getElementById('plan-district');
    if (pdSel) pdSel.addEventListener('change', refreshBlockOptions);
    // The departments come from the "Stakeholder Type" tab of the sheet.
    var deptSel = document.getElementById('stakeholderType');
    if (deptSel) {
      deptSel.innerHTML = '<option value="">Select Type / Department</option>';
      (data.departments || []).forEach(function(s) {
        var o = document.createElement('option'); o.value = s; o.textContent = s;
        deptSel.appendChild(o);
      });
    }
    var postSel = document.getElementById('adhikariPost');
    postSel.innerHTML = '<option value="">Select Post</option>';
    (data.stakeholders || []).forEach(function(s) {
      var o = document.createElement('option'); o.value = s; o.textContent = s;
      postSel.appendChild(o);
    });
    var purpSel = document.getElementById('meetingPurpose');
    purpSel.innerHTML = '<option value="">Select Purpose</option>';
    (data.purposes || []).forEach(function(p) {
      if (/^other$/i.test(p)) return;   // "Other (Specify)" is added below
      var o = document.createElement('option'); o.value = p; o.textContent = p;
      purpSel.appendChild(o);
    });
    var other = document.createElement('option'); other.value = 'Other'; other.textContent = 'Other (Specify)';
    purpSel.appendChild(other);
    // Only now, with the posts and purposes in place, can a saved choice be
    // put back: setting a select before its options exist does nothing.
    bindPlanDraft();
    restorePlanDraft();
  }
  function onPostChange() {
    var val = document.getElementById('adhikariPost').value;
    document.getElementById('row-other-post').style.display = val === 'Other' ? '' : 'none';
    if (val !== 'Other') document.getElementById('otherPost').value = '';
  }
  function onPurposeChange() {
    var val = document.getElementById('meetingPurpose').value;
    document.getElementById('row-other-purpose').style.display = val === 'Other' ? '' : 'none';
    if (val !== 'Other') document.getElementById('otherPurpose').value = '';
  }

  // ── Colleague picker ─────────────────────────────────────────
  var colleaguesLoaded = false;
  var _allColleagues   = [];

  function toggleColleaguePicker() {
    var picker = document.getElementById('colleague-picker');
    var open   = picker.style.display !== 'none';
    picker.style.display = open ? 'none' : '';
    if (!open) {
      // Clear search box every time picker opens
      var s = document.getElementById('colleague-search');
      if (s) { s.value = ''; }
      if (!colleaguesLoaded) {
        var _r = (SESSION.role || '').toLowerCase();
        var colAction, colParams;
        if (_r === 'state') {            // State → everyone
          colAction = 'getAllEmployees';      colParams = { email: SESSION.email };
        } else if (_r === 'zone') {      // Zone → own zone employees + State team
          colAction = 'getZoneTeamEmployees'; colParams = { email: SESSION.email };
        } else {                          // District / Field → active (charge) district
          colAction = 'getDistrictEmployees'; colParams = { district: ACTIVE_DISTRICT, email: SESSION.email };
        }
        gasFetch(colAction, colParams, renderColleagues, function() {
          document.getElementById('colleague-list').innerHTML =
            '<div style="padding:12px;color:#DC2626;font-size:13px;">Failed to load. Please try again.</div>';
        });
      } else {
        renderColleagueItems(_allColleagues);
      }
      // Auto-focus search
      setTimeout(function() {
        var s = document.getElementById('colleague-search');
        if (s) s.focus();
      }, 100);
    }
  }

  function renderColleagues(list) {
    colleaguesLoaded  = true;
    _allColleagues    = (list || []).sort(function(a, b) {
      return a.name.localeCompare(b.name);
    });
    renderColleagueItems(_allColleagues);
  }

  function renderColleagueItems(list) {
    var el = document.getElementById('colleague-list');
    if (!list || list.length === 0) {
      el.innerHTML = '<div style="padding:12px 14px;color:#9CA3AF;font-size:13px;">No colleagues found.</div>';
      return;
    }
    el.innerHTML = '';
    list.forEach(function(c, i) {
      var ini = c.name.trim().split(' ').map(function(w){ return w[0]; }).slice(0,2).join('').toUpperCase();
      var loc = '';
      if (c.district && c.block && c.block.toLowerCase() !== c.district.toLowerCase()) {
        loc = c.district + ' · ' + c.block;
      } else if (c.district) {
        loc = c.district;
      }
      var picked = isColleaguePicked(c.name);
      var div = document.createElement('div');
      div.className = 'colleague-item';
      if (picked) div.style.background = '#F0FDF4';
      div.innerHTML =
        '<div style="min-width:22px;font-size:11px;color:#9CA3AF;font-weight:700;text-align:right;padding-right:4px;flex-shrink:0;">' + (i + 1) + '</div>' +
        '<div class="ci-avatar">' + ini + '</div>' +
        '<div style="flex:1;">' +
          '<div class="ci-name">' + esc(c.name) + '</div>' +
          '<div class="ci-post">' + esc(c.designation) + '</div>' +
          (loc ? '<div style="font-size:10px;color:#9CA3AF;margin-top:2px;">📍 ' + esc(loc) + '</div>' : '') +
        '</div>' +
        (picked ? '<div style="color:#16A34A;font-weight:800;font-size:18px;flex-shrink:0;">✓</div>' : '');
      div.addEventListener('click', function() { selectColleague(c.name, c.designation); });
      el.appendChild(div);
    });
  }

  function filterColleagues(query) {
    var q = query.trim().toLowerCase();
    if (!q) { renderColleagueItems(_allColleagues); return; }
    var filtered = _allColleagues.filter(function(c) {
      return c.name.toLowerCase().indexOf(q) !== -1 ||
             (c.designation && c.designation.toLowerCase().indexOf(q) !== -1) ||
             (c.district && c.district.toLowerCase().indexOf(q) !== -1) ||
             (c.block && c.block.toLowerCase().indexOf(q) !== -1);
    });
    renderColleagueItems(filtered);
  }

  // Several colleagues can go to one meeting (6 Oct 2026). The two boxes hold
  // comma separated lists, names and designations in the same order. A tap on
  // a name in the list adds it, a second tap takes it out, and the list stays
  // open so more can be picked. Names can still be typed by hand; a name typed
  // without a designation keeps its place with "-".
  function colList_(id) {
    return ((document.getElementById(id) || {}).value || '').split(',').map(function(x) { return x.trim(); });
  }
  function isColleaguePicked(name) {
    var key = (name || '').trim().toLowerCase();
    return colList_('colleagueName').some(function(x) { return x && x.toLowerCase() === key; });
  }
  function selectColleague(name, post) {
    var names = colList_('colleagueName'), posts = colList_('colleaguePost'), pairs = [];
    names.forEach(function(n, i) { if (n) pairs.push({ n: n, p: posts[i] || '-' }); });
    var key = (name || '').trim().toLowerCase(), at = -1;
    pairs.forEach(function(x, i) { if (x.n.toLowerCase() === key) at = i; });
    if (at >= 0) pairs.splice(at, 1);
    else pairs.push({ n: (name || '').trim(), p: (post || '').trim() || '-' });
    document.getElementById('colleagueName').value = pairs.map(function(x) { return x.n; }).join(', ');
    var postText = pairs.map(function(x) { return x.p; }).join(', ');
    document.getElementById('colleaguePost').value = (postText === '-') ? '' : postText;
    try { savePlanDraft(); } catch (e) {}
    filterColleagues((document.getElementById('colleague-search') || {}).value || '');   // redraw the ticks
  }

  // ── Submit Meeting ───────────────────────────────────────────
  // Outline whatever is still missing, and clear it as soon as it is filled.
  // The AM/PM box is the usual one people miss, because the hour and minute
  // beside it look complete.
  function markFields(ids) {
    ['meetingDate','mt-h','mt-m','mt-ap','stakeholderType','adhikariPost','adhikariName','meetingPurpose','meetingAgenda']
      .forEach(function(id) {
        var el = document.getElementById(id);
        if (!el) return;
        var bad = ids.indexOf(id) >= 0;
        el.style.borderColor = bad ? '#DC2626' : '';
        el.style.background  = bad ? '#FEF2F2' : '';
        if (bad && !el.dataset.clearBound) {
          el.dataset.clearBound = '1';
          var clear = function(){ el.style.borderColor = ''; el.style.background = ''; };
          el.addEventListener('change', clear);
          el.addEventListener('input', clear);
        }
      });
  }

  function submitMeeting() {
    clearAlerts();
    var date     = v('meetingDate');
    var time     = getPickerTime('mt-h', 'mt-m', 'mt-ap');
    var aname    = v('adhikariName');
    var rawPost  = v('adhikariPost');
    var apost    = rawPost === 'Other' ? v('otherPost') : rawPost;
    var purpose  = v('meetingPurpose');
    var purpose2 = purpose === 'Other' ? v('otherPurpose') : purpose;
    var agenda   = v('meetingAgenda');
    if (!selectedMeetingType) { err('Please select a meeting type.'); return; }
    // Name what is missing. "Fill all required fields" sent people hunting,
    // because an unset AM/PM leaves the time blank while the hour and minute
    // sitting next to it look filled in.
    var missing = [], badIds = [];
    function need(ok, label, ids) { if (!ok) { missing.push(label); badIds = badIds.concat(ids); } }
    need(date,     'Meeting Date', ['meetingDate']);
    need(time,     'Meeting Time (choose hour, minute and AM/PM)', ['mt-h','mt-m','mt-ap']);
    // required only when the list loaded; an empty list must never block planning
    need(v('stakeholderType') || document.getElementById('stakeholderType').options.length <= 1,
         'Stakeholder Type (Department)', ['stakeholderType']);
    need(apost,    'Stakeholder Post', ['adhikariPost']);
    need(aname,    'Stakeholder Name', ['adhikariName']);
    need(purpose2, 'Meeting Purpose', ['meetingPurpose']);
    need(agenda,   'Meeting Agenda', ['meetingAgenda']);
    markFields(badIds);
    if (missing.length) { err('Still needed: ' + missing.join(', ')); return; }
    if (agenda.length < 20) { err('Please write a little more in the agenda, at least a short sentence on what you want from this meeting.'); return; }
    // State/Zone pick the meeting's district; District/Field use their active/charge district
    var mtgDistrict = ACTIVE_DISTRICT;
    var _pdRow = document.getElementById('plan-district-row');
    if (_pdRow && _pdRow.style.display !== 'none') {
      mtgDistrict = v('plan-district');
      if (!mtgDistrict) { err('Please select the district for this meeting.'); return; }
    }
    var data = {
      email: SESSION.email, employeeName: SESSION.name, district: mtgDistrict,
      block: SESSION.block, designation: SESSION.designation || SESSION.role,
      meetingDate: date, meetingTime: time, duration: selectedDuration,
      meetingType: selectedMeetingType, adhikariName: aname, adhikariPost: apost,
      adhikariBlock: v('adhikariBlock'), department: v('stakeholderType'),
      purpose: purpose2, agenda: agenda,
      colleagueName: v('colleagueName'), colleaguePost: v('colleaguePost')
    };
    if (EDIT_MID) { data.meetingId = EDIT_MID; loading(true); doUpdateMeeting(data); return; }
    // Collect optional meeting documents
    var docInput = document.getElementById('meetingDocs');
    var docFiles = (docInput && docInput.files) ? Array.prototype.slice.call(docInput.files) : [];
    if (docFiles.length > 5) { err('You can attach up to 5 documents.'); return; }
    var _docOk = /\.(pdf|docx?|xlsx?|pptx?)$/i;
    for (var di = 0; di < docFiles.length; di++) {
      if ((docFiles[di].type || '').indexOf('image/') === 0 || !_docOk.test(docFiles[di].name)) {
        err('Only PDF / Word / Excel / PPT allowed in Documents. Photos go in the Conduct step - "' + docFiles[di].name + '" is not a document.'); return;
      }
      if (docFiles[di].size > 5 * 1024 * 1024) { err('"' + docFiles[di].name + '" exceeds the 5MB limit.'); return; }
    }
    loading(true);
    if (docFiles.length === 0) { doSubmitMeeting(data); return; }
    var docs = [], done = 0;
    docFiles.forEach(function(f) {
      var reader = new FileReader();
      reader.onload = function(e) {
        docs.push({ name: f.name, type: f.type, data: e.target.result.split(',')[1] });
        if (++done === docFiles.length) { data.documents = docs; doSubmitMeeting(data); }
      };
      reader.onerror = function() { loading(false); err('Failed to read "' + f.name + '".'); };
      reader.readAsDataURL(f);
    });
  }

  function doSubmitMeeting(data) {
    gasPost('saveMeeting', data, function(res) {
      loading(false);
      if (res.success) {
        invalidateFrontCache();
        if (res.duplicate) showToast('This plan was already saved, so it was not filed a second time.');
        // Its time has already passed: it was planned after the meeting, so offer to record it now.
        var st = new Date(data.meetingDate + 'T00:00:00'), tm = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(data.meetingTime || '');
        if (tm) st.setHours((parseInt(tm[1], 10) % 12) + (/pm/i.test(tm[3]) ? 12 : 0), parseInt(tm[2], 10));
        _justSaved = (st.getTime() < Date.now()) ? { id: res.meetingId, date: data.meetingDate, time: data.meetingTime } : null;
        showSuccessModal(res.meetingId);
        resetForm();
      } else if (res.message === 'ACCESS_REVOKED') {
        forceLogout('Your access has been revoked.');
      } else {
        err('Error: ' + res.message);
      }
    }, function(e) { loading(false); err('Error: ' + e.message); });
  }

  function onDocsSelect(input) {
    var list = document.getElementById('docs-list');
    if (!input.files || !input.files.length) { list.innerHTML = ''; return; }
    var names = Array.prototype.slice.call(input.files).map(function(f) {
      return '📎 ' + esc(f.name) + ' <span style="color:#9CA3AF;">(' + (f.size/1024/1024).toFixed(1) + ' MB)</span>';
    });
    list.innerHTML = names.join('<br>');
  }

  // Does this read like a record of a real meeting, or like someone filling the
  // box to get past it? Deterministic on purpose: it runs before anything is
  // written, and before the browser sends anything at all, so a poor note costs
  // nobody a round trip and, above all, never reaches the sheet. Returns '' when
  // the note is fine, or a short reason when it is not.
  var NOTE_PLACEHOLDERS = {
    test:1, testing:1, tests:1, abc:1, xyz:1, asdf:1, qwerty:1, sample:1, dummy:1,
    na:1, none:1, nil:1, nothing:1, ok:1, okay:1, done:1, yes:1, no:1, good:1,
    check:1, checking:1, demo:1, blah:1, kuch:1, nahi:1, koi:1
  };
  function noteLooksFake_(text) {
    var t = (text || '').toString().toLowerCase();
    // The form's own labels are not the officer's words
    t = t.replace(/discussed:/g, ' ').replace(/official said:/g, ' ').replace(/next step:/g, ' ');
    var words = t.split(/\s+/)
      .map(function(w) { return w.replace(/[.,;:!?()\[\]'"\/\_-]+/g, ''); })
      .filter(function(w) { return w.length > 1; });
    if (words.length < 4) return 'it is only a few words';

    var count = {}, uniq = 0, top = 0;
    words.forEach(function(w) {
      if (!count[w]) { count[w] = 0; uniq++; }
      count[w]++;
      if (count[w] > top) top = count[w];
    });
    if (uniq < 4) return 'it is the same few words over and over';
    if (top >= 4 && (top / words.length) > 0.45) return 'one word is repeated over and over';

    var real = 0;
    for (var w2 in count) { if (!NOTE_PLACEHOLDERS[w2]) real++; }
    if (real < 3) return 'it is filler words rather than what happened';
    return '';
  }

  // ── District filter that can hold several districts at once ───────────
  // A single select could say one district or every district and nothing in
  // between, so comparing three neighbouring districts meant reading three
  // screens one after another. These are tap-on tap-off chips behind a summary
  // button: a native multiple select is close to unusable on a phone, which is
  // where this is mostly read. Picking nothing still means every district, so
  // anyone who never opens it sees what they always saw.
  var _dsPick = {};

  function dsGet(id) {
    var p = _dsPick[id] || {}, out = [];
    for (var k in p) { if (p[k]) out.push(k); }
    return out;
  }
  // The one place that decides whether a row is in scope. Compared without
  // case, because the district columns are not written consistently.
  function distMiss(pick, d) {
    if (!pick || !pick.length) return false;
    d = String(d == null ? '' : d).trim().toLowerCase();
    if (typeof pick === 'string') return d !== pick.toLowerCase();
    for (var i = 0; i < pick.length; i++) { if (String(pick[i]).toLowerCase() === d) return false; }
    return true;
  }
  function dsLabel(id) {
    var p = dsGet(id);
    return p.length === 0 ? 'All Districts' : (p.length === 1 ? p[0] : p.length + ' districts');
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

  // ── How much to write ────────────────────────────────────────
  // These fields have a minimum length, and it used to appear only as an error
  // after Submit. Showing the rule under the box, and the distance still to go,
  // means nobody writes two words and then has to come back to it.
  var CHAR_MIN = { 'c-kp-what': 20, 'c-kp-said': 20, 'meetingAgenda': 20 };
  function paintCharNote(id) {
    var ta = document.getElementById(id), note = document.getElementById('cc-' + id);
    if (!ta || !note) return;
    var n = ta.value.trim().length, min = CHAR_MIN[id];
    if (n === 0)      { note.textContent = 'At least ' + min + ' characters'; note.style.color = '#9CA3AF'; }
    else if (n < min) { note.textContent = (min - n) + ' more character' + (min - n === 1 ? '' : 's') + ' needed'; note.style.color = '#B45309'; }
    else              { note.textContent = n + ' characters, that is enough'; note.style.color = '#166534'; }
  }
  function paintAllCharNotes() { for (var id in CHAR_MIN) paintCharNote(id); }
  function bindCharNotes() {
    for (var id in CHAR_MIN) {
      (function(k) {
        var ta = document.getElementById(k);
        if (!ta || ta.dataset.ccBound) return;
        ta.dataset.ccBound = '1';
        ta.addEventListener('input', function() { paintCharNote(k); });
      })(id);
    }
    paintAllCharNotes();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindCharNotes);
  else bindCharNotes();

