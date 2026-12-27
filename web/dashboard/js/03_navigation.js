  // ── View navigation ──────────────────────────────────────────
  var TOPBAR = {
    create: { title: 'Plan Your Meeting',  sub: 'Plan your upcoming meetings' },
    manage: { title: 'Manage Meetings',    sub: 'Update meeting outcomes and action points' },
    list:     { title: 'My Meetings',      sub: '' },
    district: { title: 'District Meetings', sub: 'All meetings in your district' },
    zone:     { title: 'Zone Meetings',     sub: 'All meetings across your zone' },
    state:    { title: 'State Meetings',    sub: 'All meetings across the state' },
    analytics:{ title: 'Analytics',         sub: '' },
    block:    { title: 'Block Meetings',    sub: 'All meetings in your block' },
    staff:    { title: 'Staff Manage',      sub: 'Add, transfer or remove staff' }
  };
  function showView(view) {
    // Editing a meeting ends when the officer goes anywhere else.
    if (view !== 'create' && typeof EDIT_MID !== 'undefined' && EDIT_MID) exitEdit();
    ['create','manage','list','district','zone','state','analytics','block','staff'].forEach(function(v) {
      var vEl = document.getElementById('view-' + v);
      var nEl = document.getElementById('nav-'  + v);
      if (vEl) vEl.classList.remove('active');
      if (nEl) nEl.classList.remove('active');
    });
    AN_VIEWS.forEach(function(s) { var n = document.getElementById('nav-an-' + s); if (n) n.classList.remove('active'); });
    document.querySelector('.content-area').classList.toggle('analytics-on', view === 'analytics');
    document.getElementById('topbar-open').style.display = view === 'analytics' ? '' : 'none';
    // Block Meetings is the District Meetings screen, filled with one block.
    document.getElementById('view-' + (view === 'block' ? 'district' : view)).classList.add('active');
    var navEl = document.getElementById('nav-' + view);
    if (navEl) navEl.classList.add('active');
    clearAlerts();
    document.getElementById('topbar-title').textContent = TOPBAR[view].title;
    document.getElementById('topbar-sub').textContent   = TOPBAR[view].sub;
    if (view === 'list')     loadReports();
    if (view === 'manage')   loadManageMeetings();
    if (view === 'district') { _dmMode = 'district'; loadDistrictMeetings(); }
    if (view === 'block')    { _dmMode = 'block';    loadDistrictMeetings(); }
    if (view === 'zone')     loadZoneMeetings();
    if (view === 'state')    loadStateMeetings();
    if (view === 'staff')    admOpen();   // Staff Manage, or the Admin page's open tab
    // Close sidebar on mobile after navigation
    document.getElementById('sidebar').classList.remove('mob-open');
    document.getElementById('mob-overlay').classList.remove('mob-open');
    paintTabs(view);
    document.querySelector('.main-content').scrollTop = 0;   // a new screen starts at its top
  }

  // ── Analytics: the portal pages inside the app ────────────────
  // Analytics used to leave the app for report.html, and each of its four
  // pages was a new page, so getting back meant pressing Back again and again.
  // Now the portal opens here with ?embed=1, which hides its own menu, and the
  // menu on the left stays. One page holds all four sections, so after the
  // first load a switch is instant, and nothing goes into the browser history.
  // The pages themselves are unchanged and still open on their own to anyone.
  var AN_VIEWS = ['overview','reports','perf','rel'];
  var AN_PAGE  = { overview:'report.html', reports:'districtreports.html', perf:'teamperformance.html', rel:'stakeholders.html' };
  var AN_TOPBAR = {
    overview: { title: 'Overview',         sub: 'Meeting summary across the state' },
    reports:  { title: 'District Reports', sub: 'District-wise analytics and meeting details' },
    perf:     { title: 'Team Performance', sub: 'Who did how many meetings' },
    rel:      { title: 'Stakeholders',     sub: 'Relationships with government offices over time' }
  };
  function showAnalytics(section) {
    if (!AN_TOPBAR[section]) section = 'overview';
    showView('analytics');
    document.getElementById('nav-an-' + section).classList.add('active');
    document.getElementById('topbar-title').textContent = AN_TOPBAR[section].title;
    // Below State the analytics are the person's own districts (viewScope_ in Code.gs).
    document.getElementById('topbar-sub').textContent   = (section === 'overview' && SESSION.role !== 'State')
      ? 'Meeting summary for your area' : AN_TOPBAR[section].sub;
    document.getElementById('topbar-open').href = AN_PAGE[section];
    var fr = document.getElementById('analytics-frame'), w = null;
    try { w = fr.contentWindow; } catch (e) {}
    // Already loaded: switch the section inside it.
    try { if (w && typeof w.showView === 'function' && /[?&]embed=1/.test(w.location.search)) { w.showView(section); return; } } catch (e) {}
    var url = 'report.html?embed=1&view=' + section;
    // Still loading: replace, so the history gets no entry.
    if (fr.getAttribute('src')) { try { w.location.replace(url); return; } catch (e) {} }
    fr.setAttribute('src', url);
  }

  // ── District switcher (dual-charge leads) ─────────────────────
  function onDistrictSwitch() {
    var val = document.getElementById('district-switcher').value;
    if (!val || val.toLowerCase() === ACTIVE_DISTRICT.toLowerCase()) return;
    setActiveDistrict(val);
    document.getElementById('p-district').textContent = val;

    // Everything district-scoped must reload for the newly selected district
    invalidateFrontCache();
    colleaguesLoaded = false;
    var _cl = document.getElementById('colleague-list');
    if (_cl) _cl.innerHTML = '<div class="colleague-none">Loading...</div>';

    // If the District Meetings view is open, refresh it right away
    var dv = document.getElementById('view-district');
    if (dv && dv.classList.contains('active')) loadDistrictMeetings(true);

    showToast('Now showing: ' + val + ' district');
  }

  // ── Frontend cache (2-min TTL, invalidated on action) ───────
  var _manageCache = { data: null, ts: 0 };
  var _mymCache    = { data: null, ts: 0 };
  var _distCache   = { data: null, ts: 0 };
  var _stateCache  = { data: null, ts: 0 };
  var _zoneCache   = { data: null, ts: 0 };
  var _CACHE_TTL   = 600000; // 10 min. Safe to hold this long because every
                             // save, conduct, postpone, cancel and delete calls
                             // invalidateFrontCache() below.
  function invalidateFrontCache() {
    _manageCache.ts = 0; _mymCache.ts = 0; _distCache.ts = 0; _stateCache.ts = 0; _zoneCache.ts = 0;
    try {
      sessionStorage.removeItem('eg_manage_list');
      for (var i = sessionStorage.length - 1; i >= 0; i--) {
        var k = sessionStorage.key(i);
        if (k && k.indexOf('eg_list_') === 0) sessionStorage.removeItem(k);
      }
    } catch (e) {}
  }

  // The in-page caches die on every page load, and moving between the app and
  // the analytics pages is a full load, so each list was fetched from scratch
  // every time. Keep the last one this tab saw, draw it immediately, and let
  // the request correct it behind. Per tab only: nothing survives closing the
  // browser, which matters on a shared phone.
  function storedList(key) {
    try { return JSON.parse(sessionStorage.getItem('eg_list_' + key) || 'null'); } catch (e) { return null; }
  }
  function storeList(key, list) {
    try { sessionStorage.setItem('eg_list_' + key, JSON.stringify(list || [])); } catch (e) {}
  }

