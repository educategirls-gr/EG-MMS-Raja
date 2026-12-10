  // ── Helpers ──────────────────────────────────────────────────
  // Today as YYYY-MM-DD in the phone's own calendar. toISOString() works in UTC,
  // which between midnight and 5.30am IST still reads as yesterday, and would
  // date a meeting a day early for anyone filing late at night.
  function dayStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function v(id)  { var el = document.getElementById(id); return el ? el.value.trim() : ''; }
  function esc(s) { return s ? String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;') : ''; }

  // ── Staff Manage (27 Nov 2026) ────────────────────────────────
  // Only for the people listed in STAFF_ADMINS on the server: getDropdownData
  // says canManageStaff and the menu item appears; for everyone else nothing
  // here ever runs. The server checks every action again. Add, transfer or
  // change post/role, remove; nobody changes their own row. Each save carries
  // a reqId and a lost reply is asked again with the same one, so a repeat
  // never makes a second change.
  var _st = { data: null, mode: 'add', cur: null, reqId: '', busy: false, lists: false, tab: 'staff' };
  var ST_ROLE_COLOR = { State: '#10B981', District: '#3B82F6', Field: '#F59E0B' };
  // lists (10 Dec 2026): getDropdownData said canManageLists. The menu item is
  // then called Admin and the page gets a Lists tab; for everyone else it is
  // Staff Manage exactly as before.
  function stShowNav(on, lists) {
    _st.lists = !!lists;
    var n = document.getElementById('nav-staff'); if (n) n.style.display = (on || lists) ? '' : 'none';
    var lab = document.getElementById('nav-staff-label'), ic = document.getElementById('nav-staff-icon');
    if (lab) lab.textContent = lists ? 'Admin' : 'Staff Manage';
    if (ic)  ic.textContent  = lists ? '🛠️' : '👤';
    TOPBAR.staff = lists ? { title: 'Admin', sub: 'Staff, and the lists in the plan form' }
                         : { title: 'Staff Manage', sub: 'Add, transfer or remove staff' };
    var t = document.getElementById('adm-tabs'); if (t) t.style.display = lists ? '' : 'none';
    if (!lists) admTab('staff');
  }
  // ── Admin page tabs (10 Dec 2026) ─────────────────────────────
  function admTab(t) {
    _st.tab = (t === 'lists' && _st.lists) ? 'lists' : 'staff';
    var s = document.getElementById('adm-staff'), l = document.getElementById('adm-lists');
    if (s) s.style.display = _st.tab === 'staff' ? '' : 'none';
    if (l) l.style.display = _st.tab === 'lists' ? '' : 'none';
    ['staff', 'lists'].forEach(function(x) { var b = document.getElementById('adm-tab-' + x); if (b) b.classList.toggle('on', x === _st.tab); });
  }
  function admOpen() { if (_st.tab === 'lists') lsLoad(); else loadStaff(); }
  function admSwitch(t) { admTab(t); admOpen(); }
  function stA(s) { return esc(s).replace(/"/g, '&quot;'); }
  function stSplit(v) {
    var out = [];
    (Array.isArray(v) ? v : String(v || '').split(/[,;]/)).forEach(function(x) {
      var t = String(x || '').trim().toUpperCase().replace(/\s+/g, ' ');
      if (t && out.indexOf(t) === -1) out.push(t);
    });
    return out;
  }
  function stChecked(id) {
    return Array.prototype.map.call(document.querySelectorAll('#' + id + ' input:checked'), function(i) { return i.value; });
  }
  function loadStaff() {
    var box = document.getElementById('st-content');
    if (!_st.data) box.innerHTML = '<div class="empty-state"><div class="empty-icon">&#9203;</div><p>Loading...</p></div>';
    gasFetch('staffList', {}, function(res) {
      if (!res || !res.success) {
        if (res && res.message === 'FORBIDDEN') { stShowNav(false); showView('create'); showToast('Staff Manage is not available for your login.', 6000); return; }
        box.innerHTML = '<div class="empty-state"><p>' + esc((res && res.message) || 'Could not load the staff list.') + '</p></div>';
        return;
      }
      _st.data = res;
      stFillFilters(); stRender(); stRenderLog();
    }, function(e) {
      box.innerHTML = '<div class="empty-state"><p>' + esc(gasErrText(e)) + '</p></div>';
    });
  }
  function stDistricts() { return Object.keys((_st.data && _st.data.districts) || {}).sort(); }
  function stFillFilters() {
    var sel = document.getElementById('st-district'), keep = sel.value;
    sel.innerHTML = '<option value="">All Districts</option><option value="-">State level</option>' +
      stDistricts().map(function(d) { return '<option value="' + stA(d) + '">' + esc(d) + '</option>'; }).join('');
    sel.value = keep;
  }
  function stRows() {
    var d = document.getElementById('st-district').value, r = document.getElementById('st-role').value;
    var q = (document.getElementById('st-search').value || '').trim().toLowerCase();
    return _st.data.staff.map(function(s, i) { s._i = i; return s; }).filter(function(s) {
      var dist = (s.district || '').toUpperCase();
      if (d === '-' && dist) return false;
      if (d && d !== '-' && dist !== d && stSplit(s.addl).indexOf(d) === -1) return false;
      if (r && s.role !== r) return false;
      if (q && [s.name, s.email, s.designation, s.block, s.district, s.addl].join(' ').toLowerCase().indexOf(q) === -1) return false;
      return true;
    }).sort(function(a, b) { return (a.district || '').localeCompare(b.district || '') || (a.name || '').localeCompare(b.name || ''); });
  }
  function stRender() {
    if (!_st.data) return;
    var rows = stRows(), me = (_st.data.me || '').toLowerCase(), iAmOwner = !!_st.data.owner;
    var owners = (_st.data.owners || []).map(function(x) { return String(x).toLowerCase(); });
    var admins = (_st.data.admins || []).map(function(x) { return String(x).toLowerCase(); });
    var listAdmins = (_st.data.listAdmins || []).map(function(x) { return String(x).toLowerCase(); });
    document.getElementById('st-count').textContent = rows.length + ' of ' + _st.data.staff.length + ' people';
    if (!rows.length) {
      document.getElementById('st-content').innerHTML = '<div class="empty-state"><p>No one matches.</p></div>';
      return;
    }
    document.getElementById('st-content').innerHTML = rows.map(function(s) {
      var em = (s.email || '').toLowerCase(), mine = em === me;
      var isOwner = owners.indexOf(em) !== -1, hasKey = !isOwner && admins.indexOf(em) !== -1;
      var isAdm = hasKey && listAdmins.indexOf(em) !== -1, lvl = isAdm ? 'admin' : hasKey ? 'staff' : 'none';
      // Only the owner changes an owner's row or the row of someone else who manages staff.
      // The owner chooses each person's access here (10 Dec 2026): none, Staff Manage, or Admin.
      var acts = mine ? ''
        : (!iAmOwner && (isOwner || hasKey)) ? '<span class="st-lock">🔒 Protected</span>'
        : '<button class="st-btn" onclick="stOpen(\'edit\',' + s._i + ')">✏️ Edit</button>' +
          '<button class="st-btn st-btn-red" onclick="stOpenRemove(' + s._i + ')">🗑 Remove</button>' +
          (iAmOwner && !isOwner ? '<select class="st-level" title="Access" onchange="stSetLevel(' + s._i + ', this)" data-was="' + lvl + '">' +
            '<option value="none"' + (lvl === 'none' ? ' selected' : '') + '>No access</option>' +
            '<option value="staff"' + (lvl === 'staff' ? ' selected' : '') + '>🔑 Staff Manage</option>' +
            '<option value="admin"' + (lvl === 'admin' ? ' selected' : '') + '>🛠️ Admin (Staff + Lists)</option>' +
          '</select>' : '');
      return '<div class="st-row">' +
        '<div class="st-main"><div class="st-name">' + esc(s.name) + (mine ? ' <span class="st-you">You</span>' : '') +
          (isOwner ? ' <span class="st-you st-owner">Owner</span>' : '') +
          (isAdm ? ' <span class="st-you st-adm">🛠️ Admin</span>' : hasKey ? ' <span class="st-you st-key">🔑 Staff Manage</span>' : '') + '</div>' +
          '<div class="st-sub">' + esc(s.designation) + ' &middot; ' + esc(s.email) + '</div></div>' +
        '<div class="st-place"><div>' + esc(s.district || 'State level') + (s.addl ? ' <span class="st-addl">+ ' + esc(s.addl) + '</span>' : '') + '</div>' +
          '<div class="st-sub">' + esc(s.block || '-') + '</div></div>' +
        '<span class="badge" style="background:' + (ST_ROLE_COLOR[s.role] || '#6B7280') + ';color:#fff;">' + esc(s.role) + '</span>' +
        '<div class="st-acts">' + acts + '</div>' +
      '</div>';
    }).join('');
  }
  function stRenderLog() {
    var log = (_st.data && _st.data.log) || [], el = document.getElementById('st-log');
    var col = { Add: '#16A34A', Edit: '#2563EB', Transfer: '#7C3AED', Remove: '#B91C1C', 'Access given': '#B45309', 'Access taken': '#4B5563' };
    if (!log.length) { el.innerHTML = '<div class="empty-state" style="padding:20px;"><p>No changes made here yet.</p></div>'; return; }
    // [When, By, Action, Email, Name, Before, After, Note]
    el.innerHTML = log.map(function(r) {
      var change = r[5] && r[6] ? esc(r[5]) + ' &rarr; ' + esc(r[6]) : esc(r[6] || r[5] || '');
      return '<div class="st-log-item"><span class="st-tag" style="background:' + (col[r[2]] || '#6B7280') + ';">' + esc(r[2]) + '</span>' +
        '<b>' + esc(r[4]) + '</b> &middot; ' + change + (r[7] ? ' &middot; ' + esc(r[7]) : '') +
        '<div class="st-sub">' + esc(r[0]) + ' &middot; ' + esc(r[1]) + '</div></div>';
    }).join('');
  }
  function stModal(show, part) {
    document.getElementById('staff-overlay').style.display = show ? 'block' : 'none';
    document.getElementById('staff-modal').style.display   = show ? 'flex'  : 'none';
    document.getElementById('st-form').style.display   = part === 'form'   ? '' : 'none';
    document.getElementById('st-remove').style.display = part === 'remove' ? '' : 'none';
    ['st-f-alert', 'st-r-alert'].forEach(function(id) { var a = document.getElementById(id); a.classList.remove('show'); a.textContent = ''; });
  }
  function stClose() { if (!_st.busy) stModal(false); }
  function stNewReq() { return 'st' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function stOpen(mode, i) {
    if (!_st.data) return;
    _st.mode = mode === 'edit' ? 'edit' : 'add';
    var s = _st.mode === 'edit' ? _st.data.staff[i] : { name: '', email: '', designation: '', role: 'Field', district: '', block: '', addl: '' };
    if (!s) return;
    _st.cur = s; _st.reqId = stNewReq();
    document.getElementById('st-m-title').textContent = _st.mode === 'edit' ? 'Edit Staff' : 'Add Staff';
    document.getElementById('st-m-sub').textContent   = _st.mode === 'edit' ? s.name + ' · ' + s.email : 'They can sign in as soon as this is saved.';
    document.getElementById('st-f-name').value  = s.name || '';
    var em = document.getElementById('st-f-email');
    em.value = s.email || ''; em.readOnly = _st.mode === 'edit'; em.style.background = _st.mode === 'edit' ? '#F3F4F6' : '';
    document.getElementById('st-f-desig').value = s.designation || '';
    var seen = {};
    document.getElementById('st-desig-list').innerHTML = _st.data.staff.map(function(x) { return x.designation; })
      .filter(function(d) { if (!d || seen[d]) return false; seen[d] = 1; return true; }).sort()
      .map(function(d) { return '<option value="' + stA(d) + '">'; }).join('');
    document.getElementById('st-f-role').value = ST_ROLE_COLOR[s.role] ? s.role : 'Field';
    var ds = document.getElementById('st-f-district'), cur = (s.district || '').toUpperCase();
    ds.innerHTML = '<option value="">- Select District -</option>' +
      stDistricts().map(function(d) { return '<option value="' + stA(d) + '">' + esc(d) + '</option>'; }).join('');
    ds.value = cur;
    stDistrictChanged(s.block || '');
    var have = stSplit(s.addl);
    var extra = have.filter(function(d) { return !_st.data.districts[d]; });   // an old spelling the person already has
    document.getElementById('st-f-addl').innerHTML = stDistricts().concat(extra).map(function(d) {
      return '<label><input type="checkbox" value="' + stA(d) + '"' + (have.indexOf(d) !== -1 ? ' checked' : '') + '> ' + esc(d) + '</label>';
    }).join('');
    stRoleChanged();
    stModal(true, 'form');
    if (_st.mode === 'add') document.getElementById('st-f-name').focus();
  }
  function stDistrictChanged(keepBlocks) {
    var d = document.getElementById('st-f-district').value, box = document.getElementById('st-f-blocks');
    if (!d) { box.innerHTML = '<div class="st-sub">Pick a district first.</div>'; return; }
    var official = ((_st.data.districts || {})[d] || []).slice();
    var have = typeof keepBlocks === 'string' ? stSplit(keepBlocks) : stChecked('st-f-blocks');
    // A block the person already has under an old name is shown too, so editing
    // their post does not force a block change; only in their current district.
    var legacy = (_st.cur && d === (_st.cur.district || '').toUpperCase())
      ? stSplit(_st.cur.block).filter(function(b) { return official.indexOf(b) === -1; }) : [];
    box.innerHTML = official.concat(legacy).map(function(b) {
      return '<label><input type="checkbox" value="' + stA(b) + '"' + (have.indexOf(b) !== -1 ? ' checked' : '') + '> ' + esc(b) +
        (legacy.indexOf(b) !== -1 ? ' <span class="st-old">(old name)</span>' : '') + '</label>';
    }).join('');
  }
  function stRoleChanged() {
    var r = document.getElementById('st-f-role').value;
    // State staff cover the whole state: no district or block to pick, so none is shown.
    document.getElementById('st-dist-row').style.display   = r === 'State' ? 'none' : '';
    document.getElementById('st-blocks-row').style.display = r === 'State' ? 'none' : '';
    document.getElementById('st-block-req').style.display  = r === 'Field' ? '' : 'none';
    document.getElementById('st-addl-row').style.display  = r === 'District' ? '' : 'none';
  }
  function stAlert(id, msg) { var a = document.getElementById(id); a.textContent = msg; a.classList.add('show'); }
  // A lost reply is asked again with the same reqId; the server answers a repeat with its first answer.
  function stPost(action, body, done) {
    var tries = 0;
    (function go() {
      gasPost(action, body, function(res) { done(res || { success: false, message: 'No answer from the server.' }); }, function() {
        if (++tries <= 2) { setTimeout(go, 1500); return; }
        done({ success: false, message: 'Could not confirm. Close this and refresh the list to see whether it went through.' });
      });
    })();
  }
  function stBusy(btnId, on, label) {
    _st.busy = on;
    var b = document.getElementById(btnId);
    if (on) { b.dataset.label = b.textContent; b.textContent = label; } else if (b.dataset.label) { b.textContent = b.dataset.label; }
    b.disabled = on;
  }
  function stSave() {
    if (_st.busy) return;
    var role = document.getElementById('st-f-role').value;
    var rec = {
      name:        document.getElementById('st-f-name').value.trim(),
      email:       document.getElementById('st-f-email').value.trim().toLowerCase(),
      designation: document.getElementById('st-f-desig').value.trim(),
      role:        role,
      district:    role === 'State' ? '' : document.getElementById('st-f-district').value,
      blocks:      (role !== 'State' && document.getElementById('st-f-district').value) ? stChecked('st-f-blocks') : [],
      addl:        role === 'District' ? stChecked('st-f-addl') : []
    };
    var bad = !rec.name ? 'Name is required.'
      : !/^[^@\s]+@educategirls\.ngo$/.test(rec.email) ? 'Email must be an @educategirls.ngo address.'
      : !rec.designation ? 'Designation is required.'
      : (!rec.district && role !== 'State') ? 'Pick a district.'
      : (role === 'Field' && !rec.blocks.length) ? 'Pick at least one block.' : '';
    if (bad) { stAlert('st-f-alert', bad); return; }
    stBusy('st-f-save', true, 'Saving...');
    stPost('staffSave', { mode: _st.mode, origEmail: _st.mode === 'edit' ? _st.cur.email : '', rec: rec, reqId: _st.reqId }, function(res) {
      stBusy('st-f-save', false);
      if (res.success) { stModal(false); showToast(res.message || 'Saved.', 7000); loadStaff(); return; }
      if (res.message === 'FORBIDDEN') { stModal(false); stShowNav(false); showView('create'); return; }
      _st.reqId = stNewReq();   // a refused save may be corrected and sent again as a new request
      stAlert('st-f-alert', res.message || 'Not saved.');
    });
  }
  // Owner only (the server checks again): choose a person's access.
  //   none   nothing;   staff  Staff Manage;   admin  the whole Admin page (Staff + Lists)
  function stSetLevel(i, sel) {
    var s = _st.data && _st.data.staff[i], level = sel.value, was = sel.getAttribute('data-was');
    if (!s || _st.busy || level === was) { sel.value = was; return; }
    var q = level === 'admin' ? 'Make ' + s.name + ' an Admin?\n\nThey will be able to add, transfer and remove staff, and change the Posts, Meeting Purpose and Department lists of the plan form. They cannot change you or anyone else who has access.'
          : level === 'staff' ? 'Give ' + s.name + ' the Staff Manage access only?\n\nThey will be able to add, transfer and remove staff' + (was === 'admin' ? ', but no longer change the lists.' : ', but not change you or anyone else who has access.')
          : 'Take all access away from ' + s.name + '?';
    if (!confirm(q)) { sel.value = was; return; }
    _st.busy = true;
    showToast(level === 'none' ? 'Taking access away...' : 'Giving access...', 3000);
    stPost('staffSetAccess', { email: s.email, level: level, reqId: stNewReq() }, function(res) {
      _st.busy = false;
      showToast(res.message === 'FORBIDDEN' ? 'Only the owner can do this.' : (res.message || (res.success ? 'Done.' : 'Not changed.')), 7000);
      loadStaff();
    });
  }
  function stOpenRemove(i) {
    var s = _st.data && _st.data.staff[i];
    if (!s) return;
    _st.cur = s; _st.reqId = stNewReq();
    document.getElementById('st-m-title').textContent = 'Remove Staff';
    document.getElementById('st-m-sub').textContent   = s.email;
    document.getElementById('st-r-who').innerHTML = 'Remove <b>' + esc(s.name) + '</b> (' + esc(s.designation) + ', ' + esc(s.district || 'State level') + ')?';
    document.getElementById('st-r-reason').value = '';
    stModal(true, 'remove');
  }
  function stRemove() {
    if (_st.busy || !_st.cur) return;
    stBusy('st-r-btn', true, 'Removing...');
    stPost('staffRemove', { email: _st.cur.email, reason: document.getElementById('st-r-reason').value.trim(), reqId: _st.reqId }, function(res) {
      stBusy('st-r-btn', false);
      if (res.success) { stModal(false); showToast(res.message || 'Removed.', 7000); loadStaff(); return; }
      if (res.message === 'FORBIDDEN') { stModal(false); stShowNav(false); showView('create'); return; }
      _st.reqId = stNewReq();
      stAlert('st-r-alert', res.message || 'Not removed.');
    });
  }

  // ── Admin page, Lists tab (10 Dec 2026) ───────────────────────
  // The dropdown lists of the plan form: Posts, Meeting Purpose, Department.
  // Add (at the end, at the top, or after an item), move up or down, remove.
  // Each change names the item's place and words as this page saw them, and
  // the server refuses it if the list has moved on since. No rename on purpose
  // (a renamed post splits into two in the reports). "Other" stays in Posts.
  var _ls = { data: null, key: 'posts', busy: false };
  function lsIsOther(x) { return /^other$/i.test(x || ''); }
  function lsLoad() {
    var box = document.getElementById('ls-content');
    if (!_ls.data) box.innerHTML = '<div class="empty-state"><div class="empty-icon">&#9203;</div><p>Loading...</p></div>';
    gasFetch('adminLists', {}, function(res) {
      if (!res || !res.success) {
        if (res && res.message === 'FORBIDDEN') { stShowNav(true, false); loadStaff(); showToast('Lists are not available for your login.', 6000); return; }
        box.innerHTML = '<div class="empty-state"><p>' + esc((res && res.message) || 'Could not load the lists.') + '</p></div>';
        return;
      }
      _ls.data = res; lsRender(); lsRenderLog();
    }, function(e) {
      box.innerHTML = '<div class="empty-state"><p>' + esc(gasErrText(e)) + '</p></div>';
    });
  }
  function lsPick(k) { _ls.key = k; document.getElementById('ls-new').value = ''; lsRender(); }
  function lsCur() { return (_ls.data && _ls.data.lists[_ls.key]) || { label: '', items: [] }; }
  function lsRender() {
    if (!_ls.data) return;
    var order = _ls.data.order || Object.keys(_ls.data.lists);
    if (order.indexOf(_ls.key) === -1) _ls.key = order[0];
    document.getElementById('ls-pick').innerHTML = order.map(function(k) {
      var L = _ls.data.lists[k];
      return '<button type="button" class="adm-chip' + (k === _ls.key ? ' on' : '') + '" onclick="lsPick(\'' + k + '\')">' +
        esc(L.label) + ' <span class="adm-n">' + (L.items || []).length + '</span></button>';
    }).join('');
    var L = lsCur(), items = L.items || [];
    var endOther = items.length && lsIsOther(items[items.length - 1]);
    document.getElementById('ls-after').innerHTML =
      '<option value="">' + (endOther ? 'At the end (before Other)' : 'At the end') + '</option>' +
      '<option value="-1">At the top</option>' +
      items.map(function(x, i) { return '<option value="' + i + '">After ' + (i + 1) + '. ' + esc(x) + '</option>'; }).join('');
    document.getElementById('ls-count').textContent = items.length + ' items, from the ' + L.tab + ' tab of the sheet';
    var box = document.getElementById('ls-content');
    document.getElementById('ls-new').disabled = !!L.error;
    document.getElementById('ls-add-btn').disabled = !!L.error;
    if (L.error) { box.innerHTML = '<div class="empty-state"><p>' + esc(L.error) + '</p></div>'; return; }
    if (!items.length) { box.innerHTML = '<div class="empty-state"><p>This list is empty.</p></div>'; return; }
    box.innerHTML = items.map(function(x, i) {
      var keep = L.keepOther && lsIsOther(x);
      return '<div class="ls-row"><span class="ls-num">' + (i + 1) + '</span><span class="ls-text">' + esc(x) + '</span>' +
        '<div class="ls-acts">' +
          '<button type="button" class="st-btn" title="Move up" onclick="lsMove(' + i + ',\'up\')"' + (i === 0 ? ' disabled' : '') + '>&#8593;</button>' +
          '<button type="button" class="st-btn" title="Move down" onclick="lsMove(' + i + ',\'down\')"' + (i === items.length - 1 ? ' disabled' : '') + '>&#8595;</button>' +
          (keep ? '<span class="st-lock" title="It opens the box where people type a post that is not in the list">🔒 Stays</span>'
                : '<button type="button" class="st-btn st-btn-red" onclick="lsRemove(' + i + ')">🗑 Remove</button>') +
        '</div></div>';
    }).join('');
  }
  function lsRenderLog() {
    var log = (_ls.data && _ls.data.log) || [], el = document.getElementById('ls-log');
    var col = { Add: '#16A34A', Remove: '#B91C1C', Move: '#2563EB' };
    if (!log.length) { el.innerHTML = '<div class="empty-state" style="padding:20px;"><p>No changes made here yet.</p></div>'; return; }
    // [When, By, Action, Email, Name (the list), Before, After, Note]
    el.innerHTML = log.map(function(r) {
      var act = String(r[2] || '').replace(/^List:\s*/, ''), tag = act.charAt(0).toUpperCase() + act.slice(1);
      var what = tag === 'Add' ? esc(r[6]) : tag === 'Remove' ? esc(r[5]) : esc(r[5]) + ' &rarr; ' + esc(r[6]);
      return '<div class="st-log-item"><span class="st-tag" style="background:' + (col[tag] || '#6B7280') + ';">' + esc(tag) + '</span>' +
        '<b>' + esc(r[4]) + '</b> &middot; ' + what + (r[7] ? ' &middot; ' + esc(r[7]) : '') +
        '<div class="st-sub">' + esc(r[0]) + ' &middot; ' + esc(r[1]) + '</div></div>';
    }).join('');
  }
  function lsLock(on) {
    Array.prototype.forEach.call(document.querySelectorAll('#adm-lists button, #ls-new, #ls-after'), function(b) { b.disabled = on; });
  }
  // One change; a lost reply is asked again with the same reqId (stPost), so it is never made twice.
  function lsSend(body) {
    if (_ls.busy) return;
    _ls.busy = true; lsLock(true);
    body.list = _ls.key;
    body.reqId = 'ls' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    stPost('adminListChange', body, function(res) {
      _ls.busy = false; lsLock(false);
      if (res.message === 'FORBIDDEN') { stShowNav(true, false); admOpen(); showToast('Lists are not available for your login.', 6000); return; }
      showToast(res.message || (res.success ? 'Done.' : 'Not changed.'), res.success ? 6000 : 9000);
      if (res.success && body.op === 'add') document.getElementById('ls-new').value = '';
      lsLoad();
    });
  }
  function lsAdd() {
    if (_ls.busy || !_ls.data) return;
    var t = (document.getElementById('ls-new').value || '').trim().replace(/\s+/g, ' ');
    var L = lsCur(), items = L.items || [];
    if (!t) { showToast('Type the new item first.', 4000); document.getElementById('ls-new').focus(); return; }
    if (/^[=+\-@]/.test(t)) { showToast('It cannot start with = + - or @.', 6000); return; }
    var dup = items.filter(function(x) { return x.toLowerCase() === t.toLowerCase(); })[0];
    if (dup) { showToast('"' + dup + '" is already in ' + L.label + '.', 6000); return; }
    var a = document.getElementById('ls-after').value, body = { op: 'add', text: t };
    if (a === '-1') body.after = -1;
    else if (a !== '') { body.after = parseInt(a, 10); body.expect = items[body.after]; }
    if (!confirm('Add "' + t + '" to ' + L.label + '?\n\nEveryone will see it in the plan form.')) return;
    lsSend(body);
  }
  function lsRemove(i) {
    var L = lsCur(), x = (L.items || [])[i];
    if (_ls.busy || x == null) return;
    if (!confirm('Remove "' + x + '" from ' + L.label + '?\n\nIt goes out of the plan form\'s dropdown. Meetings already saved keep it as they are.')) return;
    lsSend({ op: 'remove', at: i, expect: x });
  }
  function lsMove(i, dir) {
    var x = (lsCur().items || [])[i];
    if (_ls.busy || x == null) return;
    lsSend({ op: dir, at: i, expect: x });
  }

  // Parse "15 Apr 2026" → timestamp  (also handles legacy DD-MM-YYYY)
  var _MON = {Jan:0,Feb:1,Mar:2,Apr:3,May:4,Jun:5,Jul:6,Aug:7,Sep:8,Oct:9,Nov:10,Dec:11};
  function toTs(d) {
    if (!d) return 0;
    var p = d.trim().split(' ');
    if (p.length === 3 && _MON[p[1]] !== undefined) {
      return new Date(parseInt(p[2]), _MON[p[1]], parseInt(p[0])).getTime();
    }
    var parts = d.split('-');
    if (parts.length === 3) return new Date(parseInt(parts[2]), parseInt(parts[1])-1, parseInt(parts[0])).getTime();
    return 0;
  }
  function relDate(d) {
    var ts = toTs(d);
    if (!ts) return d || '';
    var today = new Date(); today.setHours(0,0,0,0);
    var diff = Math.round((ts - today.getTime()) / 86400000);
    if (diff === 0)  return 'Today';
    if (diff === 1)  return 'Tomorrow';
    if (diff === -1) return 'Yesterday';
    if (diff > 1  && diff <= 7)   return diff + ' days ahead';
    if (diff < -1 && diff >= -7)  return Math.abs(diff) + ' days ago';
    return d;
  }
  function err(msg) {
    var el = document.getElementById('alert-err');
    el.textContent = msg; el.className = 'alert alert-error show';
    el.scrollIntoView({ behavior:'smooth', block:'center' });
  }
  function clearAlerts() {
    document.getElementById('alert-err').className = 'alert alert-error';
    document.getElementById('alert-ok').className  = 'alert alert-success';
  }
  var _savingTimers = [];
  function loading(on) {
    var b = document.getElementById('btn-submit');
    b.disabled = on;
    b.innerHTML = on ? '<span class="spinner"></span>Saving...' : 'Save Meeting Plan';
    _savingTimers.forEach(clearTimeout);
    _savingTimers = [];
    var note = document.getElementById('save-slow-note');
    if (!on) { if (note) note.style.display = 'none'; return; }
    // Google's front door can take half a minute on a weak connection. Without a
    // word on screen people assume it failed and save again, and the same
    // meeting lands in the sheet twice.
    function say(ms, text) {
      _savingTimers.push(setTimeout(function() {
        if (!note) return;
        note.textContent = text;
        note.style.display = 'block';
      }, ms));
    }
    say(8000,  'Still saving. The server is slow right now, please do not press Save again.');
    say(25000, 'Still saving. Nothing is lost, and pressing Save again would only file the meeting twice.');
  }
  function resetForm(keepDraft) {
    // Covers Reset and a successful save, which both land here. Leaving an
    // edit passes keepDraft, so a plan being typed before it is not lost.
    if (!keepDraft) clearPlanDraft();
    ['mt-h','mt-m','mt-ap','adhikariName','stakeholderType','adhikariPost','otherPost',
     'meetingPurpose','otherPurpose','meetingAgenda','colleagueName','colleaguePost'].forEach(function(id) {
      var el = document.getElementById(id); if (el) el.value = '';
    });
    selectedMeetingType = '';
    selectedDuration    = '';
    document.querySelectorAll('.mtg-type-card').forEach(function(c) { c.classList.remove('selected'); });
    document.querySelectorAll('.dur-btn').forEach(function(b) { b.classList.remove('selected'); });
    var today = dayStr();
    document.getElementById('meetingDate').value = today;
    document.getElementById('meetingDate').min   = dayStr(new Date(Date.now() - 864e5));   // a day back is allowed
    document.getElementById('row-other-post').style.display    = 'none';
    document.getElementById('row-other-purpose').style.display = 'none';
    document.getElementById('colleague-picker').style.display  = 'none';
    colleaguesLoaded = false;
    var di = document.getElementById('meetingDocs'); if (di) di.value = '';
    var dl = document.getElementById('docs-list');   if (dl) dl.innerHTML = '';
    var pd = document.getElementById('plan-district'); if (pd) pd.value = '';
    var ab = document.getElementById('adhikariBlock'); if (ab) ab.value = '';
    paintAllCharNotes();
  }

