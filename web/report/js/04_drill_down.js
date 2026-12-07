  // ── Drill-down from the Overview (4 Dec 2026) ─────────────────
  // Asked for by the team: a number on the summary should open what is behind
  // it. Every card, bar and row on the Overview now opens the meetings it
  // counts, then district by district and block by block, with a trail at the
  // top to step back, and a link to that district's full report. It reads the
  // same meeting list as District Reports (_allMeetings), cut to the viewer's
  // area inside the app like everything else here; the count shown is the
  // count of the list itself.
  /* DRILL LOGIC START */
  var DD_TYPE_ALIAS = { 'group meeting':'Group/Joint Meeting', 'joint visit':'Group/Joint Meeting', 'dept. review':'Group/Joint Meeting' };
  function ddType(t) { t = String(t == null ? '' : t).trim(); return DD_TYPE_ALIAS[t.toLowerCase()] || t; }
  function ddUp(s) { return String(s == null ? '' : s).trim().toUpperCase(); }
  function ddDone(m) { return m.status === 'Conducted'; }
  function ddPending(m) { return m.status === 'Planned' || m.status === 'Follow-up' || m.status === 'Postponed'; }
  // Blocks as District Reports counts them (the officer's block), so a block
  // here and the same block there show the same meetings.
  var DD_NONE = { block:'No block (district level)', officer:'Not recorded', post:'Not recorded' };
  var DD_DIM = {
    district: { label:'district',    key:function(m) { return distLabel(m.district); } },
    block:    { label:'block',       key:function(m) { return ddUp(m.block) || DD_NONE.block; } },
    officer:  { label:'officer',     key:function(m) { return String(m.employeeName || '').trim() || DD_NONE.officer; } },
    post:     { label:'designation', key:function(m) { return String(m.post || '').trim() || DD_NONE.post; } },
    office:   { label:'office',      key:function(m) { return relOfficeLabel(m); } }
  };
  // A page's own list as a test: the meetings it has on screen, by id.
  function ddFromList(list) {
    var ids = {};
    (list || []).forEach(function(m) { ids[String(m.meetingId || '').trim()] = 1; });
    return function(m) { return !!ids[String(m.meetingId || '').trim()]; };
  }
  // What each number on the Overview counts (as getDashboardStats does), and
  // the order it opens up in.
  function ddDef(kind, val) {
    var v = String(val == null ? '' : val).trim();
    var D = {
      all:       { title:'All meetings',   test:function() { return true; } },
      conducted: { title:'Conducted',      test:ddDone },
      pending:   { title:'Pending',        test:ddPending },
      cancelled: { title:'Cancelled',      test:function(m) { return m.status === 'Cancelled'; } },
      staff:     { title:'Active staff',   test:ddDone, levels:['officer'] },
      group:     { title:'Group sessions', test:function(m) { return ddDone(m) && /group/i.test(ddType(m.meetingType)); } },
      mom:       { title:'MoM prepared',   test:function(m) { return ddDone(m) && !!String(m.momUrl || '').trim(); } },
      month:     { title:'Conducted in ' + v, test:function(m) { return ddDone(m) && monthKey(m.conductDate || m.date) === v; }, report:{ month:v } },
      district:  { title:distLabel(v),     test:function(m) { return ddUp(m.district) === ddUp(v); }, levels:['block'], district:v },
      purpose:   { title:v,                test:function(m) { return String(m.purpose || '').trim() === v; } },
      dept:      { title:v,                test:function(m) { return String(m.department || '').trim() === v; }, report:{ dept:v } },
      type:      { title:v,                test:function(m) { return ddType(m.meetingType) === v; } }
    }[kind];
    if (!D) return null;
    if (!D.levels) D.levels = ['district', 'block'];
    return D;
  }
  function ddRows(st, all) {
    return (all || []).filter(function(m) {
      if (!st.def.test(m)) return false;
      for (var i = 0; i < st.path.length; i++) {
        if (DD_DIM[st.path[i].dim].key(m) !== st.path[i].val) return false;
      }
      return true;
    });
  }
  function ddGroups(dim, rows) {
    var by = {}, out = [];
    rows.forEach(function(m) {
      var k = DD_DIM[dim].key(m);
      if (!by[k]) { by[k] = { name:k, n:0, done:0, none:k === DD_NONE[dim] }; out.push(by[k]); }
      by[k].n++;
      if (ddDone(m)) by[k].done++;
    });
    // largest first; the ones with no block or officer recorded last
    return out.sort(function(a, b) { return (a.none - b.none) || b.n - a.n || a.name.localeCompare(b.name); });
  }
  // The next way to open the list up: the first level not used yet that splits
  // it in two or more. A level with one group would only add a step, so it is
  // passed over (a block officer's list goes straight to the meetings).
  function ddNext(st, rows) {
    var used = {};
    st.path.forEach(function(p) { used[p.dim] = 1; });
    for (var i = 0; i < st.def.levels.length; i++) {
      var dim = st.def.levels[i];
      if (used[dim]) continue;
      var g = ddGroups(dim, rows);
      if (g.length > 1) return { dim:dim, groups:g };
    }
    return null;
  }
  // The one district a list is about, if it is about exactly one (for the link to its report).
  function ddOneDistrict(st, rows) {
    if (st.def.district) return st.def.district;
    var first = null, same = true;
    rows.forEach(function(m) {
      var k = ddUp(m.district);
      if (first === null) first = k; else if (k !== first) same = false;
    });
    return (same && first) ? String(rows[0].district).trim() : '';
  }
  function ddByDate(a, b) { return dateVal(b.conductDate || b.date) - dateVal(a.conductDate || a.date); }
  /* DRILL LOGIC END */

  function ddAttr(kind, val) {
    return 'data-drill="' + kind + '"' + (val == null ? '' : ' data-val="' + esc(val) + '"') +
           ' tabindex="0" role="button" title="See the meetings behind this"';
  }
  var _dd = null, DD_PAGE = 40;
  // The other pages build their own list for a number when it is tapped:
  // ddRef keeps the builder and gives the attributes that point to it. Each
  // page clears its own when it draws again.
  var _ddRefs = { rp:[], pf:[], rel:[] };
  function ddRef(ns, make) {
    _ddRefs[ns].push(make);
    return 'data-drill="ref" data-val="' + ns + ':' + (_ddRefs[ns].length - 1) + '" tabindex="0" role="button" title="See the meetings behind this"';
  }
  function ddOpen(kind, val) {
    if (kind === 'ref') {
      var r = String(val || '').split(':'), make = (_ddRefs[r[0]] || [])[+r[1]];
      if (make) ddOpenDef(make());
      return;
    }
    ddOpenDef(ddDef(kind, val));
  }
  function ddOpenDef(def) {
    if (!def) return;
    _dd = { def:def, path:[], shown:DD_PAGE, failed:false };
    document.getElementById('dd-ov').classList.add('open');
    document.getElementById('dd-panel').classList.add('open');
    ddRender();
    if (!_allMeetings) ensureMeetings(function(ok) { if (!_dd) return; _dd.failed = !ok; ddRender(); });
    try { document.getElementById('dd-x').focus(); } catch (e) {}
  }
  function ddClose() {
    _dd = null;
    document.getElementById('dd-ov').classList.remove('open');
    document.getElementById('dd-panel').classList.remove('open');
  }
  function ddTop() { document.getElementById('dd-body').scrollTop = 0; }
  function ddCard(m) {
    var links = [];
    if (m.momUrl)   links.push('<a href="' + esc(m.momUrl) + '" target="_blank" rel="noopener">MoM</a>');
    if (m.photoUrl) links.push('<a href="' + esc(m.photoUrl) + '" target="_blank" rel="noopener">Photos</a>');
    if (m.govtMom)  links.push('<a href="' + esc(String(m.govtMom).split(/\s*,\s*/)[0]) + '" target="_blank" rel="noopener">Govt MoM</a>');
    var blk = ddUp(m.block);
    var badge = ddDone(m) ? 'badge-c' : (m.status === 'Cancelled' ? 'badge-x' : 'badge-p');
    return '<div class="dd-m">' +
      '<div class="dd-m-top"><span class="dd-m-date">' + esc(m.conductDate || m.date || '-') + '</span>' +
        '<span class="' + badge + '">' + esc(m.status || '-') + '</span>' +
        (m.meetingType ? '<span class="badge-type">' + esc(ddType(m.meetingType)) + '</span>' : '') +
        '<span class="dd-m-id">' + esc(m.meetingId) + '</span></div>' +
      '<div class="dd-m-who"><strong>' + esc(m.stakeholderName || '-') + '</strong>' +
        (m.stakeholderPost ? ' &middot; ' + esc(m.stakeholderPost) : '') +
        (m.department ? ' &middot; <span class="dd-m-dept">' + esc(m.department) + '</span>' : '') + '</div>' +
      '<div class="dd-m-sub">' + esc(m.employeeName || '-') + ' &middot; ' + esc(distLabel(m.district)) + (blk ? ', ' + esc(blk) : '') +
        (m.purpose ? ' &middot; ' + esc(m.purpose) : '') + '</div>' +
      (links.length ? '<div class="dd-m-links">' + links.join('') + '</div>' : '') +
    '</div>';
  }
  function ddRender() {
    var st = _dd;
    if (!st) return;
    var trail = [st.def.title].concat(st.path.map(function(p) { return p.val; }));
    var c = '<button type="button" class="dd-crumb" data-dd-go="-1">' + esc(st.def.from || 'Overview') + '</button>';
    trail.forEach(function(t, i) {
      c += '<span class="dd-sep">&rsaquo;</span>' + (i === trail.length - 1
        ? '<span class="dd-crumb cur">' + esc(t) + '</span>'
        : '<button type="button" class="dd-crumb" data-dd-go="' + i + '">' + esc(t) + '</button>');
    });
    document.getElementById('dd-crumbs').innerHTML = c;
    var body = document.getElementById('dd-body');
    if (!_allMeetings) {
      body.innerHTML = '<div class="dd-empty">' + (st.failed ? 'Could not load the meetings. Tap Refresh and try again.' : 'Loading the meetings&hellip;') + '</div>';
      return;
    }
    var rows = ddRows(st, _allMeetings).sort(ddByDate);
    var done = 0, pend = 0, canc = 0;
    rows.forEach(function(m) { if (ddDone(m)) done++; else if (ddPending(m)) pend++; else if (m.status === 'Cancelled') canc++; });
    var mix = [];
    if (done) mix.push(done + ' conducted');
    if (pend) mix.push(pend + ' pending');
    if (canc) mix.push(canc + ' cancelled');
    var dist = st.def.noReport ? '' : ddOneDistrict(st, rows);
    var h = '<div class="dd-sum"><div><span class="dd-n">' + rows.length + '</span> meeting' + (rows.length === 1 ? '' : 's') +
            (mix.length > 1 ? ' <span class="dd-mix">(' + mix.join(', ') + ')</span>' : '') +
            (st.def.note ? '<div class="dd-note">' + esc(st.def.note) + '</div>' : '') + '</div>' +
            (dist ? '<button type="button" class="dd-report" data-dd-report="' + esc(dist) + '">Open ' + esc(distLabel(dist)) + ' district report &rsaquo;</button>' : '') +
            '</div>';
    if (!rows.length) { body.innerHTML = h + '<div class="dd-empty">No meeting here yet.</div>'; return; }
    var nx = ddNext(st, rows);
    if (nx) {
      h += '<div class="section-label">By ' + DD_DIM[nx.dim].label + ' &middot; tap one to open it</div><div class="dd-groups">' +
        nx.groups.map(function(g) {
          return '<button type="button" class="dd-group" data-dd-dim="' + nx.dim + '" data-dd-val="' + esc(g.name) + '">' +
                 '<div class="dd-gname">' + esc(g.name) + '</div><div class="dd-gnum">' + g.n + '</div>' +
                 (g.done !== g.n ? '<div class="dd-gsub">' + g.done + ' conducted</div>' : '') + '</button>';
        }).join('') + '</div>';
    }
    h += '<div class="section-label" style="margin-top:16px;">Meetings, latest first</div>' + rows.slice(0, st.shown).map(ddCard).join('');
    if (rows.length > st.shown) {
      h += '<button type="button" class="dd-more" data-dd-more="1">Show ' + Math.min(DD_PAGE, rows.length - st.shown) +
           ' more (' + (rows.length - st.shown) + ' left)</button>';
    }
    body.innerHTML = h;
  }
  // The district's full report, on the same filters where District Reports has them.
  function ddGoReport(dist) {
    var want = ddUp(dist), pick = dist, extra = (_dd && _dd.def.report) || {}, blk = '';
    (_dd ? _dd.path : []).forEach(function(p) { if (p.dim === 'block' && p.val !== DD_NONE.block) blk = p.val; });
    allDistrictList().forEach(function(x) { if (ddUp(x) === want) pick = x; });
    _dsPick['rp-district-sel'] = {};
    _dsPick['rp-district-sel'][pick] = true;
    ['rp-block-sel', 'rp-month-sel', 'rp-dept-sel'].forEach(function(id) { document.getElementById(id).value = ''; });
    if (_allMeetings) {
      populateReportBlocks();
      var bs = document.getElementById('rp-block-sel');
      if (blk) Array.prototype.forEach.call(bs.options, function(o) { if (o.value && ddUp(o.value) === blk) bs.value = o.value; });
      populateReportMonths();
      if (extra.month) document.getElementById('rp-month-sel').value = extra.month;
      if (extra.dept)  document.getElementById('rp-dept-sel').value = extra.dept;
    }
    ddClose();
    var app = null;
    try { if (window.parent !== window && typeof window.parent.showAnalytics === 'function') app = window.parent; } catch (e) {}
    if (app) app.showAnalytics('reports'); else showView('reports');
    try { document.querySelector('.content-area').scrollTop = 0; } catch (e) {}
  }
  (function() {
    var area = document.querySelector('.content-area');
    function hit(e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-drill]') : null;
      if (!t || (e.target.closest && e.target.closest('a'))) return null;
      return t;
    }
    // Capture phase: a number inside a block or department card opens its
    // meetings, and the card's own click (filter the page) does not also run.
    area.addEventListener('click', function(e) {
      var t = hit(e);
      if (!t) return;
      e.stopPropagation();
      ddOpen(t.getAttribute('data-drill'), t.getAttribute('data-val'));
    }, true);
    area.addEventListener('keydown', function(e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var t = hit(e);
      if (!t) return;
      e.preventDefault(); e.stopPropagation();
      ddOpen(t.getAttribute('data-drill'), t.getAttribute('data-val'));
    }, true);
    document.getElementById('dd-ov').addEventListener('click', ddClose);
    document.getElementById('dd-x').addEventListener('click', ddClose);
    document.getElementById('dd-panel').addEventListener('click', function(e) {
      if (!_dd || !e.target.closest) return;
      var b = e.target.closest('[data-dd-go],[data-dd-dim],[data-dd-more],[data-dd-report]');
      if (!b) return;
      if (b.hasAttribute('data-dd-go')) {
        var lv = parseInt(b.getAttribute('data-dd-go'), 10);
        if (lv < 0) { ddClose(); return; }
        _dd.path = _dd.path.slice(0, lv); _dd.shown = DD_PAGE; ddRender(); ddTop();
      } else if (b.hasAttribute('data-dd-dim')) {
        _dd.path.push({ dim:b.getAttribute('data-dd-dim'), val:b.getAttribute('data-dd-val') }); _dd.shown = DD_PAGE; ddRender(); ddTop();
      } else if (b.hasAttribute('data-dd-more')) {
        _dd.shown += DD_PAGE; ddRender();
      } else {
        ddGoReport(b.getAttribute('data-dd-report'));
      }
    });
    document.addEventListener('keydown', function(e) { if (e.key === 'Escape' && _dd) ddClose(); });
  })();

