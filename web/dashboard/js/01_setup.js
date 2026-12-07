  var GAS_URL = 'https://script.google.com/macros/s/AKfycbxtYbZLg3IKvrlxRGY9An_L9qB6qi2NiVuuGdjFsxcsR65tPIffYeXvAWxqklgMwJG4/exec';
  var _myDistricts = [];   // full district list for this role's scope (State→all, Zone→zone's)

  // ── District list ────────────────────────────────────────────
  // Same mapping as ZONE_DISTRICTS / STATE_EXTRA_DISTRICTS in Code.gs, kept here
  // so the Meeting District dropdown is ready the instant the page opens instead
  // of waiting for a round trip to Apps Script. WHEN A DISTRICT IS ADDED OR MOVED,
  // CHANGE IT IN BOTH PLACES: Code.gs (ZONE_DISTRICTS) and here. The server is still
  // asked in the background and its answer wins, so a forgotten edit here only means
  // the dropdown is briefly out of date, never wrong once the answer lands.
  // Rajasthan has no zones: one group holds every district with EG staff.
  var ZONE_DISTRICTS = {
    'RAJASTHAN': ['BALOTRA','BANSWARA','BARAN','JAISALMER','JALORE','JHALAWAR','JODHPUR',
                  'NAGAUR','PALI','RAJSAMAND','SALUMBAR','SIROHI','UDAIPUR']
  };
  // Every district of Rajasthan, for State users planning (official record,
  // 12 Oct 2026). Same list as RJ_DISTRICT_BLOCKS in Code.gs, whose answer wins.
  var RJ_DISTRICTS = [
    'AJMER','ALWAR','BALOTRA','BANSWARA','BARAN','BARMER','BEAWAR','BHARATPUR','BHILWARA','BIKANER',
    'BUNDI','CHITTORGARH','CHURU','DAUSA','DEEG','DHOLPUR','DIDWANA-KUCHAMAN','DUNGARPUR','GANGANAGAR',
    'HANUMANGARH','JAIPUR','JAISALMER','JALORE','JHALAWAR','JHUNJHUNU','JODHPUR','KARAULI',
    'KHAIRTHAL-TIJARA','KOTA','KOTPUTLI-BEHROR','NAGAUR','PALI','PHALODI','PRATAPGARH','RAJSAMAND',
    'SALUMBAR','SAWAI MADHOPUR','SIKAR','SIROHI','TONK','UDAIPUR'
  ];
  // Older spellings still in a saved sign-in, shown under the official name.
  var DISTRICT_ALIASES = { 'BALOTARA': 'BALOTRA', 'JALOR': 'JALORE' };
  // Selectable by everyone when planning, but not part of any zone
  var STATE_EXTRA_DISTRICTS = ['JAIPUR'];

  // Mirrors getPlanDistricts() in Code.gs: this role's scope plus the state-only extras.
  function planDistrictsLocal() {
    var role = (SESSION && SESSION.role || '').toString().trim(), base = [];
    if (role === 'Zone') {
      var zn = (SESSION.zone || '').toString().trim().toUpperCase().replace(/\s+/g, '');
      for (var z in ZONE_DISTRICTS) {
        if (z.toUpperCase().replace(/\s+/g, '') === zn) { base = ZONE_DISTRICTS[z].slice(); break; }
      }
    } else if (role === 'State') {
      base = RJ_DISTRICTS.slice();
    } else {
      base = MY_DISTRICTS.slice();   // District / Field → their own district(s)
    }
    base = base.concat(STATE_EXTRA_DISTRICTS);
    var seen = {}, out = [];
    base.forEach(function(d) {
      var k = (d || '').toString().trim();
      k = DISTRICT_ALIASES[k.toUpperCase()] || k;
      if (k && !seen[k.toUpperCase()]) { seen[k.toUpperCase()] = 1; out.push(k); }
    });
    return out.sort();
  }

  var SESSION = (function() {
    // localStorage first, so reopening the app does not mean signing in again.
    // sessionStorage is still read for anyone who signed in before this change.
    try {
      var s = localStorage.getItem('eg_grm_session');
      if (s) return JSON.parse(s);
    } catch(e) {}
    try { return JSON.parse(sessionStorage.getItem('eg_grm_session') || 'null'); } catch(e) { return null; }
  })();
  if (!SESSION) { window.location.href = 'index.html'; }

  // Districts this user has charge of (primary + any additional charge). Falls back to
  // the single primary district for older sessions that predate the switcher.
  var MY_DISTRICTS = (SESSION && SESSION.districts && SESSION.districts.length)
                       ? SESSION.districts : (SESSION ? [SESSION.district] : []);

  // Active district context - which district all district-scoped views operate on.
  // Persisted in sessionStorage so report.html stays in sync with the switcher here.
  var ACTIVE_DISTRICT = (function() {
    var d = '';
    try { d = sessionStorage.getItem('eg_grm_active_district') || ''; } catch(e) {}
    if (d && MY_DISTRICTS.map(function(x){ return (x||'').toLowerCase(); }).indexOf(d.toLowerCase()) === -1) d = '';
    return d || (SESSION ? SESSION.district : '');
  })();
  function setActiveDistrict(d) {
    ACTIVE_DISTRICT = d;
    try { sessionStorage.setItem('eg_grm_active_district', d); } catch(e) {}
  }

